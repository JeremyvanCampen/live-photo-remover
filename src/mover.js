const fs = require('fs-extra');
const path = require('path');
const chalk = require('chalk');

class FileMover {
  constructor() {
    this.movedFiles = [];
    this.errors = [];
  }

  /**
   * Move duplicate files to a removed folder
   * @param {Array} filesToRemove - Array of file metadata objects to move
   * @param {string} sourceDir - Source directory (where files are currently)
   * @param {object} options - Options for moving files
   * @returns {Promise<object>} Results of the move operation
   */
  async moveFiles(filesToRemove, sourceDir, options = {}) {
    const {
      removedFolderName = 'removed_live_photos',
      dryRun = false,
      createTimestampFolder = true
    } = options;

    console.log(chalk.blue(`📦 ${dryRun ? 'DRY RUN - ' : ''}Moving ${filesToRemove.length} files...`));

    // Create removed folder path
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').split('T')[0];
    const removedDir = createTimestampFolder
      ? path.join(sourceDir, removedFolderName, timestamp)
      : path.join(sourceDir, removedFolderName);

    // Reset state
    this.movedFiles = [];
    this.errors = [];
    let totalSize = 0;

    // Calculate total size before moving files
    for (const fileData of filesToRemove) {
      try {
        const filePath = fileData.filePath || fileData;
        const stats = await fs.stat(filePath);
        totalSize += stats.size;
      } catch (error) {
        // File might not exist, skip size calculation for this file
      }
    }

    if (!dryRun) {
      try {
        await fs.ensureDir(removedDir);
        console.log(chalk.green(`✅ Created removed folder: ${removedDir}`));
      } catch (error) {
        console.error(chalk.red(`❌ Failed to create removed folder: ${error.message}`));
        throw error;
      }
    }

    // Process files in batches to avoid overwhelming the filesystem
    const batchSize = 10;
    const totalBatches = Math.ceil(filesToRemove.length / batchSize);
    let completedFiles = 0;

    for (let i = 0; i < filesToRemove.length; i += batchSize) {
      const batch = filesToRemove.slice(i, i + batchSize);
      const batchNum = Math.floor(i / batchSize) + 1;

      await Promise.all(batch.map(async (fileData) => {
        await this._moveFile(fileData, removedDir, dryRun);
        completedFiles++;
      }));
    }

    // Show completion message
    console.log(chalk.green(`✅ Move operation completed`));

    const results = {
      totalFiles: filesToRemove.length,
      movedSuccessfully: this.movedFiles.length,
      errors: this.errors.length,
      removedDirectory: removedDir,
      movedFiles: this.movedFiles,
      errorDetails: this.errors,
      totalSize: totalSize,
      dryRun
    };

    this._printResults(results);
    return results;
  }

  /**
   * Move a single file to the removed directory with descriptive naming
   * @param {object} fileData - File metadata object
   * @param {string} removedDir - Destination directory
   * @param {boolean} dryRun - Whether this is a dry run
   */
  async _moveFile(fileData, removedDir, dryRun) {
    try {
      const filePath = fileData.filePath || fileData; // Handle both objects and strings
      const fileName = path.basename(filePath);

      // Generate descriptive filename for moved file
      const nameInfo = this._generateDescriptiveName(fileData, fileName);
      const destinationPath = path.join(removedDir, nameInfo.fileName);


      // Check if source file exists
      if (!dryRun && !(await fs.pathExists(filePath))) {
        throw new Error(`Source file does not exist: ${filePath}`);
      }

      // Handle filename conflicts
      const finalDestination = await this._resolveNameConflict(destinationPath, dryRun);

      if (dryRun) {
        // Silent dry run - just track what would be moved
        this.movedFiles.push({
          source: filePath,
          destination: finalDestination,
          fileName: fileName,
          descriptiveName: path.basename(finalDestination),
          matchInfo: nameInfo.matchInfo
        });
      } else {
        await fs.move(filePath, finalDestination);

        this.movedFiles.push({
          source: filePath,
          destination: finalDestination,
          fileName: fileName,
          descriptiveName: path.basename(finalDestination),
          matchInfo: nameInfo.matchInfo
        });
      }
    } catch (error) {
      const filePath = fileData.filePath || fileData;
      const fileName = path.basename(filePath);
      console.error(chalk.red(`   ❌ Failed to move ${fileName}: ${error.message}`));

      this.errors.push({
        filePath,
        fileName,
        error: error.message
      });
    }
  }

  /**
   * Generate a descriptive filename for the moved file
   * @param {object} fileData - File metadata object
   * @param {string} originalFileName - Original filename
   * @returns {object} Object with descriptive filename and match info
   */
  _generateDescriptiveName(fileData, originalFileName) {
    // If it's just a string path, return original name
    if (typeof fileData === 'string') {
      return {
        fileName: originalFileName,
        matchInfo: null
      };
    }

    const ext = path.extname(originalFileName);
    const baseName = path.basename(originalFileName, ext);

    // Keep original filenames - much cleaner and easier to identify
    const matchInfo = fileData.matchedStillImages ?
      `🎯 Live Photo MOV removed (HEIC kept): ${fileData.matchedStillImages.join(', ')}` :
      'Live Photo MOV component removed';

    return {
      fileName: originalFileName, // Keep the exact original name
      matchInfo: matchInfo
    };
  }

  /**
   * Resolve filename conflicts by adding a number suffix
   * @param {string} destinationPath - Intended destination path
   * @param {boolean} dryRun - Whether this is a dry run
   * @returns {Promise<string>} Final destination path
   */
  async _resolveNameConflict(destinationPath, dryRun) {
    if (dryRun) {
      // For dry run, just return the original path
      return destinationPath;
    }

    let finalPath = destinationPath;
    let counter = 1;

    while (await fs.pathExists(finalPath)) {
      const ext = path.extname(destinationPath);
      const nameWithoutExt = path.basename(destinationPath, ext);
      const dir = path.dirname(destinationPath);

      finalPath = path.join(dir, `${nameWithoutExt}_${counter}${ext}`);
      counter++;
    }

    return finalPath;
  }

  /**
   * Create a manifest file listing all moved files
   * @param {object} results - Results from moveFiles operation
   * @param {string} manifestPath - Path where to save the manifest
   */
  async createManifest(results, manifestPath) {
    const manifest = {
      timestamp: new Date().toISOString(),
      operation: results.dryRun ? 'DRY_RUN' : 'MOVE_FILES',
      summary: {
        totalFiles: results.totalFiles,
        movedSuccessfully: results.movedSuccessfully,
        errors: results.errors
      },
      removedDirectory: results.removedDirectory,
      movedFiles: results.movedFiles.map(file => ({
        originalPath: file.source,
        newPath: file.destination,
        originalFileName: file.fileName,
        descriptiveFileName: file.descriptiveName || file.fileName
      })),
      errors: results.errorDetails
    };

    try {
      await fs.writeJson(manifestPath, manifest, { spaces: 2 });
      console.log(chalk.green(`📄 Manifest saved to: ${manifestPath}`));
    } catch (error) {
      console.warn(chalk.yellow(`⚠️  Could not save manifest: ${error.message}`));
    }
  }

  /**
   * Restore files from the removed directory back to their original locations
   * @param {string} manifestPath - Path to the manifest file
   * @returns {Promise<object>} Results of the restore operation
   */
  async restoreFiles(manifestPath) {
    try {
      const manifest = await fs.readJson(manifestPath);
      console.log(chalk.blue(`🔄 Restoring ${manifest.movedFiles.length} files...`));

      const restored = [];
      const errors = [];

      for (const fileInfo of manifest.movedFiles) {
        try {
          // Ensure the original directory exists
          await fs.ensureDir(path.dirname(fileInfo.originalPath));

          // Move file back
          await fs.move(fileInfo.newPath, fileInfo.originalPath);
          restored.push(fileInfo);

          console.log(chalk.green(`   ✅ Restored: ${fileInfo.fileName}`));
        } catch (error) {
          errors.push({
            file: fileInfo,
            error: error.message
          });
          console.error(chalk.red(`   ❌ Failed to restore ${fileInfo.fileName}: ${error.message}`));
        }
      }

      const results = {
        totalFiles: manifest.movedFiles.length,
        restoredSuccessfully: restored.length,
        errors: errors.length,
        restoredFiles: restored,
        errorDetails: errors
      };

      console.log(chalk.green(`\n✅ Restore complete: ${results.restoredSuccessfully}/${results.totalFiles} files restored`));

      return results;
    } catch (error) {
      console.error(chalk.red(`❌ Failed to read manifest: ${error.message}`));
      throw error;
    }
  }

  /**
   * Print results summary with file size information
   * @param {object} results - Results object
   */
  _printResults(results) {
    console.log(chalk.bold('\n📊 MOVE OPERATION RESULTS'));
    console.log('═'.repeat(40));

    if (results.dryRun) {
      console.log(chalk.blue('🔍 DRY RUN MODE - No files were actually moved'));
    }

    console.log(chalk.green(`✅ Successfully processed: ${results.movedSuccessfully}/${results.totalFiles} files`));

    // Show total size (calculated before moving)
    if (results.totalSize > 0) {
      const sizeInMB = (results.totalSize / (1024 * 1024)).toFixed(2);
      const sizeInGB = (results.totalSize / (1024 * 1024 * 1024)).toFixed(2);

      if (results.totalSize > 1024 * 1024 * 1024) {
        console.log(chalk.blue(`💾 Total data ${results.dryRun ? 'would be ' : ''}moved: ${sizeInGB} GB`));
      } else {
        console.log(chalk.blue(`💾 Total data ${results.dryRun ? 'would be ' : ''}moved: ${sizeInMB} MB`));
      }
    }

    if (results.errors > 0) {
      console.log(chalk.red(`❌ Errors: ${results.errors}`));
      console.log(chalk.yellow('\nError details:'));
      for (const error of results.errorDetails) {
        console.log(chalk.red(`   • ${error.fileName}: ${error.error}`));
      }
    }

    if (!results.dryRun) {
      console.log(chalk.blue(`📁 Files moved to: ${results.removedDirectory}`));
    }
  }
}

module.exports = FileMover;
