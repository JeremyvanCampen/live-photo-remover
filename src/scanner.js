const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');

class DirectoryScanner {
  constructor() {
    this.supportedExtensions = new Set(['.heic', '.heif', '.mov', '.jpg', '.jpeg']);
  }

  /**
   * Scan directory for HEIC and MOV files
   * @param {string} dirPath - Directory to scan
   * @param {function} progressCallback - Optional progress callback
   * @returns {Promise<Array>} Array of file paths
   */
  async scanDirectory(dirPath, progressCallback = null) {
    console.log(chalk.blue(`🔍 Scanning directory: ${dirPath}`));
    
    const files = [];
    
    try {
      await this._scanRecursive(dirPath, files, progressCallback);
      
      console.log(chalk.green(`✅ Found ${files.length} HEIC/MOV/JPG files`));
      return files;
    } catch (error) {
      console.error(chalk.red(`❌ Error scanning directory: ${error.message}`));
      throw error;
    }
  }

  /**
   * Recursively scan directory
   * @param {string} currentDir - Current directory being scanned
   * @param {Array} files - Array to collect file paths
   * @param {function} progressCallback - Progress callback
   */
  async _scanRecursive(currentDir, files, progressCallback) {
    try {
      const entries = await fs.readdir(currentDir, { withFileTypes: true });
      
      for (const entry of entries) {
        const fullPath = path.join(currentDir, entry.name);
        
        if (entry.isDirectory()) {
          // Skip hidden directories and common system folders
          if (!entry.name.startsWith('.') && 
              !entry.name.toLowerCase().includes('trash') &&
              !entry.name.toLowerCase().includes('recycle')) {
            await this._scanRecursive(fullPath, files, progressCallback);
          }
        } else if (entry.isFile()) {
          const ext = path.extname(entry.name).toLowerCase();
          
          if (this.supportedExtensions.has(ext)) {
            files.push(fullPath);
            
            if (progressCallback) {
              progressCallback(files.length);
            }
          }
        }
      }
    } catch (error) {
      // Log warning but continue scanning other directories
      console.warn(chalk.yellow(`⚠️  Could not access directory: ${currentDir} - ${error.message}`));
    }
  }

  /**
   * Group files by directory for better organization
   * @param {Array} files - Array of file paths
   * @returns {Map} Map of directory -> files
   */
  groupFilesByDirectory(files) {
    const grouped = new Map();
    
    for (const file of files) {
      const dir = path.dirname(file);
      
      if (!grouped.has(dir)) {
        grouped.set(dir, []);
      }
      
      grouped.get(dir).push(file);
    }
    
    return grouped;
  }

  /**
   * Filter files by extension
   * @param {Array} files - Array of file paths
   * @param {string} extension - Extension to filter by (e.g., '.heic')
   * @returns {Array} Filtered files
   */
  filterByExtension(files, extension) {
    return files.filter(file => 
      path.extname(file).toLowerCase() === extension.toLowerCase()
    );
  }

  /**
   * Get file statistics
   * @param {Array} files - Array of file paths
   * @returns {object} Statistics object
   */
  getFileStats(files) {
    const stats = {
      total: files.length,
      heic: 0,
      mov: 0,
      directories: new Set(),
      totalSize: 0
    };

    for (const file of files) {
      const ext = path.extname(file).toLowerCase();
      const dir = path.dirname(file);
      
      stats.directories.add(dir);
      
        if (ext === '.heic' || ext === '.heif') {
        stats.heic++;
      } else if (ext === '.mov') {
        stats.mov++;
      } else if (ext === '.jpg' || ext === '.jpeg') {
        stats.jpg = (stats.jpg || 0) + 1;
      }
    }

    stats.directories = stats.directories.size;
    
    return stats;
  }
}

module.exports = DirectoryScanner;
