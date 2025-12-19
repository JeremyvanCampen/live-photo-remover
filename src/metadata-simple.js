const { spawn } = require('child_process');
const path = require('path');
const chalk = require('chalk');

class SimpleMetadataExtractor {
  constructor() {
    this.exiftoolPath = this._findExifTool();
    this.persistentProcess = null;
    this.isProcessReady = false;
  }

  /**
   * Find ExifTool executable
   * @returns {string} Path to exiftool
   */
  _findExifTool() {
    // Common ExifTool locations
    const commonPaths = [
      'exiftool',
      '/usr/local/bin/exiftool',
      '/opt/homebrew/bin/exiftool',
      '/usr/bin/exiftool',
      'C:\\Windows\\exiftool.exe',
      'C:\\Program Files\\exiftool\\exiftool.exe',
      path.join(process.cwd(), 'exiftool.exe')
    ];

    return 'exiftool'; // Let the system find it in PATH
  }

  /**
   * Extract ContentIdentifier from HEIC or MOV file using command line exiftool
   * @param {string} filePath - Path to the file
   * @returns {Promise<string|null>} ContentIdentifier or null if not found
   */
  async extractContentIdentifier(filePath) {
    try {
      const metadata = await this._runExifTool([
        '-ContentIdentifier',
        '-Content Identifier',
        '-MediaGroupUUID',
        '-j',
        filePath
      ]);
      
      if (metadata && metadata.length > 0) {
        const data = metadata[0];
        // ExifTool returns "Content Identifier" with a space!
        return data['Content Identifier'] || data.ContentIdentifier || data.MediaGroupUUID || null;
      }
      
      return null;
    } catch (error) {
      console.warn(chalk.yellow(`⚠️  Could not read metadata from ${path.basename(filePath)}: ${error.message}`));
      return null;
    }
  }

  /**
   * Check if a file is a Live Photo component
   * @param {string} filePath - Path to the file
   * @returns {Promise<boolean>} True if file is part of a Live Photo
   */
  async isLivePhotoComponent(filePath) {
    try {
      const ext = path.extname(filePath).toLowerCase();
      
      // HEIC files with ContentIdentifier are Live Photo stills
      if (ext === '.heic' || ext === '.heif') {
        const contentId = await this.extractContentIdentifier(filePath);
        return !!contentId;
      }
      
      // JPG files are generally NOT Live Photo components (they're exports/conversions)
      if (ext === '.jpg' || ext === '.jpeg') {
        return false;
      }
      
      // MOV files need additional checks
      if (ext === '.mov') {
        const metadata = await this._runExifTool([
          '-ContentIdentifier',
          '-Content Identifier', 
          '-MediaGroupUUID', 
          '-Make', 
          '-Model', 
          '-CreationDate',
          '-j', 
          filePath
        ]);
        
        if (metadata && metadata.length > 0) {
          const data = metadata[0];
          const hasContentId = !!(data['Content Identifier'] || data.ContentIdentifier || data.MediaGroupUUID);
          const isAppleDevice = !!(data.Make === 'Apple' || 
                                  (data.Model && (data.Model.includes('iPhone') || data.Model.includes('iPad'))));
          
          return hasContentId && isAppleDevice;
        }
      }
      
      return false;
    } catch (error) {
      return false;
    }
  }

  /**
   * Extract comprehensive metadata for analysis
   * @param {string} filePath - Path to the file
   * @returns {Promise<object>} Metadata object
   */
  async extractFullMetadata(filePath) {
    try {
      const metadata = await this._runExifTool([
        '-ContentIdentifier',
        '-Content Identifier',
        '-MediaGroupUUID', 
        '-Make',
        '-Model',
        '-CreationDate',
        '-DateTimeOriginal',
        '-FileSize',
        '-j',
        filePath
      ]);
      
      const ext = path.extname(filePath).toLowerCase();
      const fileName = path.basename(filePath);
      
      let data = {};
      if (metadata && metadata.length > 0) {
        data = metadata[0];
      }
      
      return {
        filePath,
        fileName,
        extension: ext,
        contentIdentifier: data['Content Identifier'] || data.ContentIdentifier || data.MediaGroupUUID,
        creationDate: data.CreationDate || data.DateTimeOriginal,
        make: data.Make,
        model: data.Model,
        fileSize: data.FileSize,
        isLivePhoto: await this.isLivePhotoComponent(filePath)
      };
    } catch (error) {
      console.warn(chalk.yellow(`⚠️  Error extracting metadata from ${path.basename(filePath)}: ${error.message}`));
      return {
        filePath,
        fileName: path.basename(filePath),
        extension: path.extname(filePath).toLowerCase(),
        contentIdentifier: null,
        creationDate: null,
        make: null,
        model: null,
        fileSize: null,
        isLivePhoto: false,
        error: error.message
      };
    }
  }

  /**
   * Run ExifTool command and parse JSON output (fallback method)
   * @param {Array} args - Command line arguments
   * @returns {Promise<Array>} Parsed JSON metadata
   */
  _runExifTool(args) {
    return new Promise((resolve, reject) => {
      const process = spawn(this.exiftoolPath, args, {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      let stdout = '';
      let stderr = '';

      process.stdout.on('data', (data) => {
        stdout += data.toString();
      });

      process.stderr.on('data', (data) => {
        stderr += data.toString();
      });

      process.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`ExifTool exited with code ${code}: ${stderr}`));
          return;
        }

        try {
          const result = JSON.parse(stdout);
          resolve(result);
        } catch (parseError) {
          reject(new Error(`Failed to parse ExifTool output: ${parseError.message}`));
        }
      });

      process.on('error', (error) => {
        if (error.code === 'ENOENT') {
          reject(new Error('ExifTool not found. Please install ExifTool and ensure it\'s in your PATH.'));
        } else {
          reject(error);
        }
      });
    });
  }

  /**
   * Test if ExifTool is available
   * @returns {Promise<boolean>} True if ExifTool is available
   */
  async testExifTool() {
    try {
      await this._runExifTool(['-ver']);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * Start persistent ExifTool process for better performance
   */
  async _startPersistentProcess() {
    if (this.persistentProcess && !this.persistentProcess.killed) {
      return; // Already running
    }

    try {
      const { spawn } = require('child_process');
      this.persistentProcess = spawn(this.exiftoolPath, ['-stay_open', 'True', '-@', '-'], {
        stdio: ['pipe', 'pipe', 'pipe']
      });

      this.isProcessReady = true;
      
      // Handle process errors
      this.persistentProcess.on('error', (error) => {
        console.warn(chalk.yellow(`⚠️  ExifTool persistent process error: ${error.message}`));
        this.isProcessReady = false;
      });

      this.persistentProcess.on('exit', () => {
        this.isProcessReady = false;
      });

    } catch (error) {
      console.warn(chalk.yellow(`⚠️  Could not start persistent ExifTool process: ${error.message}`));
      this.isProcessReady = false;
    }
  }

  /**
   * Extract metadata from multiple files in parallel batches with live progress
   * @param {Array} filePaths - Array of file paths
   * @param {number} batchSize - Number of files to process in parallel
   * @returns {Promise<Array>} Array of metadata objects
   */
  async extractMetadataBatch(filePaths, batchSize = 50) {
    console.log(chalk.blue(`🚀 Processing ${filePaths.length} files in batches of ${batchSize}...`));
    
    // Start persistent process if not already running
    await this._startPersistentProcess();
    
    const results = [];
    const totalBatches = Math.ceil(filePaths.length / batchSize);
    let completedFiles = 0;
    
    for (let i = 0; i < filePaths.length; i += batchSize) {
      const batch = filePaths.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;
      
      // Process batch in parallel with individual file progress tracking
      const batchPromises = batch.map(async (filePath, index) => {
        const result = await this.extractFullMetadata(filePath);
        completedFiles++;
        
        // Update progress for every file
        const percentage = ((completedFiles / filePaths.length) * 100).toFixed(1);
        process.stdout.write(`\r${chalk.blue(`   📦 Batch ${batchNum}/${totalBatches} | Files ${completedFiles}/${filePaths.length} (${percentage}%) | Current: ${path.basename(filePath)}`)}`);
        
        return result;
      });
      
      const batchResults = await Promise.all(batchPromises);
      results.push(...batchResults);
    }
    
    // Clear the progress line and show completion
    process.stdout.write(`\r${chalk.green(`   ✅ Completed: ${totalBatches} batches | ${filePaths.length} files processed (100.0%)`)}\n`);
    
    return results;
  }

  /**
   * Use persistent ExifTool process for better performance
   * @param {Array} args - ExifTool arguments
   * @returns {Promise<Array>} Parsed JSON metadata
   */
  async _runExifToolPersistent(args) {
    if (!this.isProcessReady || !this.persistentProcess) {
      // Fall back to regular process if persistent isn't available
      return this._runExifTool(args);
    }

    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let responseReceived = false;

      const cleanup = () => {
        this.persistentProcess.stdout.removeAllListeners('data');
        this.persistentProcess.stderr.removeAllListeners('data');
      };

      const onStdout = (data) => {
        stdout += data.toString();
        
        // Look for the end marker that indicates response is complete
        if (stdout.includes('{ready}')) {
          responseReceived = true;
          cleanup();
          
          try {
            // Remove the {ready} marker and parse JSON
            const jsonData = stdout.replace('{ready}', '').trim();
            if (jsonData) {
              const result = JSON.parse(jsonData);
              resolve(result);
            } else {
              resolve([]);
            }
          } catch (parseError) {
            reject(new Error(`Failed to parse ExifTool output: ${parseError.message}`));
          }
        }
      };

      const onStderr = (data) => {
        stderr += data.toString();
      };

      // Set up listeners
      this.persistentProcess.stdout.on('data', onStdout);
      this.persistentProcess.stderr.on('data', onStderr);

      // Send command to persistent process
      const command = args.join('\n') + '\n-execute\n';
      this.persistentProcess.stdin.write(command);

      // Timeout after 10 seconds
      setTimeout(() => {
        if (!responseReceived) {
          cleanup();
          reject(new Error(`ExifTool timeout after 10 seconds`));
        }
      }, 10000);
    });
  }

  /**
   * Clean up persistent ExifTool process
   */
  async cleanup() {
    if (this.persistentProcess && !this.persistentProcess.killed) {
      try {
        // Send quit command to persistent process
        this.persistentProcess.stdin.write('-stay_open\nFalse\n');
        
        // Wait a bit for graceful shutdown
        await new Promise(resolve => setTimeout(resolve, 100));
        
        if (!this.persistentProcess.killed) {
          this.persistentProcess.kill();
        }
      } catch (error) {
        console.warn(chalk.yellow('Warning: Could not properly close persistent ExifTool process'));
      }
    }
    
    this.persistentProcess = null;
    this.isProcessReady = false;
  }
}

module.exports = SimpleMetadataExtractor;
