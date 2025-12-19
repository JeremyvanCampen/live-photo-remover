#!/usr/bin/env node

const { program } = require('commander');
const path = require('path');
const fs = require('fs-extra');
const chalk = require('chalk');
const ora = require('ora');

const DirectoryScanner = require('./scanner');
const MetadataExtractor = require('./metadata-simple'); // Use simple version for better pkg compatibility
const DuplicateDetector = require('./duplicates');
const FileMover = require('./mover');

// Package info
const packageJson = require('../package.json');

class LivePhotoCleaner {
  constructor() {
    this.scanner = new DirectoryScanner();
    this.metadataExtractor = new MetadataExtractor();
    this.duplicateDetector = new DuplicateDetector();
    this.fileMover = new FileMover();
  }

  /**
   * Main processing function
   * @param {string} targetDir - Directory to process
   * @param {object} options - Command line options
   */
  async process(targetDir, options) {
    const startTime = Date.now();
    
    try {
      console.log(chalk.bold.blue('🎯 Live Photo Duplicate Cleaner'));
      console.log(chalk.blue(`📁 Target directory: ${targetDir}`));
      console.log(chalk.blue(`🔧 Mode: ${options.dryRun ? 'DRY RUN' : 'LIVE'}`));
      console.log('─'.repeat(60));

      // Validate target directory
      await this._validateDirectory(targetDir);

      // Step 1: Scan directory for HEIC/MOV files
      const spinner = ora('Scanning directory for HEIC/MOV files...').start();
      const files = await this.scanner.scanDirectory(targetDir, (count) => {
        spinner.text = `Scanning directory... Found ${count} files`;
      });
      spinner.succeed(`Found ${files.length} HEIC/MOV files`);

      if (files.length === 0) {
        console.log(chalk.yellow('No HEIC, MOV, or JPG files found. Nothing to process.'));
        return;
      }

      // Show file statistics
      const stats = this.scanner.getFileStats(files);
      console.log(chalk.blue(`📊 File statistics:`));
      console.log(`   HEIC files: ${stats.heic}`);
      console.log(`   MOV files: ${stats.mov}`);
      console.log(`   JPG files: ${stats.jpg || 0}`);
      console.log(`   Directories: ${stats.directories}`);

      // Step 2: Extract metadata from all files (using parallel batch processing)
      // Note: No spinner here since extractMetadataBatch shows its own live progress
      const filesWithMetadata = await this.metadataExtractor.extractMetadataBatch(files, 50);

      // Step 3: Analyze for duplicates
      const analysisResults = this.duplicateDetector.analyzeFiles(filesWithMetadata);
      
      // Step 4: Show analysis report (verbose mode shows more details)
      const report = this.duplicateDetector.generateReport(analysisResults, options.verbose);
      console.log(report);

      // Step 5: Handle duplicates
      if (analysisResults.filesToRemove.length === 0) {
        console.log(chalk.green('🎉 No duplicate Live Photos found!'));
        return;
      }

      // Ask for confirmation if not in auto mode
      if (!options.auto && !options.dryRun) {
        const shouldProceed = await this._askForConfirmation(analysisResults.filesToRemove.length);
        if (!shouldProceed) {
          console.log(chalk.yellow('Operation cancelled by user.'));
          return;
        }
      }

      // Step 6: Move duplicate files
      const fileObjectsToRemove = this.duplicateDetector.getFileObjectsToRemove(analysisResults);
      const moveResults = await this.fileMover.moveFiles(fileObjectsToRemove, targetDir, {
        removedFolderName: options.outputFolder,
        dryRun: options.dryRun,
        createTimestampFolder: options.timestamp
      });

      // Step 7: Create manifest
      if (options.manifest && !options.dryRun) {
        const manifestPath = path.join(targetDir, `live-photo-cleaner-manifest-${Date.now()}.json`);
        await this.fileMover.createManifest(moveResults, manifestPath);
      }

      // Show completion summary
      const duration = ((Date.now() - startTime) / 1000).toFixed(1);
      console.log(chalk.bold.green(`\n🎉 Operation completed in ${duration}s`));
      
      if (!options.dryRun) {
        console.log(chalk.blue(`📁 Duplicate files moved to: ${moveResults.removedDirectory}`));
      }

    } catch (error) {
      console.error(chalk.red(`❌ Error: ${error.message}`));
      if (options.verbose) {
        console.error(chalk.red(error.stack));
      }
      process.exit(1);
    } finally {
      // Cleanup
      await this.metadataExtractor.cleanup();
    }
  }

  /**
   * Validate that the target directory exists and is accessible
   * @param {string} targetDir - Directory to validate
   */
  async _validateDirectory(targetDir) {
    try {
      const stat = await fs.stat(targetDir);
      if (!stat.isDirectory()) {
        throw new Error(`Path is not a directory: ${targetDir}`);
      }
    } catch (error) {
      if (error.code === 'ENOENT') {
        throw new Error(`Directory does not exist: ${targetDir}`);
      }
      throw new Error(`Cannot access directory: ${targetDir} - ${error.message}`);
    }
  }

  /**
   * Ask user for confirmation before proceeding
   * @param {number} fileCount - Number of files to be moved
   * @returns {Promise<boolean>} Whether to proceed
   */
  async _askForConfirmation(fileCount) {
    // For now, just proceed automatically
    // In a real implementation, you might want to use a library like 'inquirer'
    console.log(chalk.yellow(`⚠️  About to move ${fileCount} duplicate files.`));
    console.log(chalk.blue('Use --dry-run to preview changes first, or --auto to skip confirmation.'));
    return true;
  }
}

// CLI Setup
program
  .name('live-photo-cleaner')
  .description('Remove duplicate Live Photos from directories')
  .version(packageJson.version)
  .argument('<directory>', 'Directory to scan for duplicate Live Photos')
  .option('-d, --dry-run', 'Preview changes without actually moving files', false)
  .option('-a, --auto', 'Run automatically without confirmation prompts', false)
  .option('-o, --output-folder <name>', 'Name of the folder to move duplicates to', 'removed_live_photos')
  .option('-t, --timestamp', 'Create timestamped subfolder in output directory', true)
  .option('-m, --manifest', 'Create a manifest file for moved files', true)
  .option('-v, --verbose', 'Show detailed error information', false)
  .action(async (directory, options) => {
    const targetDir = path.resolve(directory);
    const cleaner = new LivePhotoCleaner();
    await cleaner.process(targetDir, options);
  });

// Add restore command
program
  .command('restore')
  .description('Restore files using a manifest file')
  .argument('<manifest>', 'Path to the manifest file')
  .action(async (manifestPath) => {
    try {
      const fileMover = new FileMover();
      await fileMover.restoreFiles(path.resolve(manifestPath));
    } catch (error) {
      console.error(chalk.red(`❌ Restore failed: ${error.message}`));
      process.exit(1);
    }
  });

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  console.error(chalk.red('💥 Uncaught Exception:'), error.message);
  process.exit(1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error(chalk.red('💥 Unhandled Rejection at:'), promise, 'reason:', reason);
  process.exit(1);
});

// Parse command line arguments
program.parse();
