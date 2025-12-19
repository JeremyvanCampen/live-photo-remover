const path = require('path');
const chalk = require('chalk');

class DuplicateDetector {
  constructor() {
    this.livePhotoGroups = new Map(); // contentId -> array of files
    this.processedFiles = new Map(); // filePath -> metadata
  }

  /**
   * Process files and group them by ContentIdentifier and find redundant MOV files
   * @param {Array} filesWithMetadata - Array of file metadata objects
   * @returns {object} Analysis results
   */
  analyzeFiles(filesWithMetadata) {
    console.log(chalk.blue('🔍 Analyzing files for Live Photo groups and redundant videos...'));
    
    // Reset state
    this.livePhotoGroups.clear();
    this.processedFiles.clear();
    
    let livePhotoComponents = 0;
    let standaloneFiles = 0;
    
    // ONLY group by ContentIdentifier - NO filename-based grouping
    for (const fileData of filesWithMetadata) {
      this.processedFiles.set(fileData.filePath, fileData);
      
      // Group ONLY by ContentIdentifier (Live Photos)
      if (fileData.contentIdentifier && fileData.isLivePhoto) {
        const contentId = fileData.contentIdentifier;
        
        if (!this.livePhotoGroups.has(contentId)) {
          this.livePhotoGroups.set(contentId, []);
        }
        
        this.livePhotoGroups.get(contentId).push(fileData);
        livePhotoComponents++;
      } else {
        standaloneFiles++;
      }
    }
    
    const results = this._analyzeGroups();
    
    // NO additional redundant file detection - only ContentIdentifier-based duplicates
    results.redundantMovFiles = [];
    // results.filesToRemove already contains duplicates from _analyzeGroups()
    
    console.log(chalk.green(`✅ Analysis complete:`));
    console.log(`   📸 Live Photo components: ${livePhotoComponents}`);
    console.log(`   📁 Live Photo groups: ${this.livePhotoGroups.size}`);
    console.log(`   ✅ Complete Live Photos (MOV will be removed): ${results.completeGroups.length}`);
    console.log(`   🔄 Duplicate groups: ${results.duplicateGroups.length}`);
    console.log(`   📄 Standalone files: ${standaloneFiles}`);
    
    return results;
  }

  /**
   * Analyze grouped files to remove MOV files from Live Photo pairs
   * @returns {object} Analysis results
   */
  _analyzeGroups() {
    const completeGroups = [];
    const incompleteGroups = [];
    const duplicateGroups = [];
    const filesToRemove = [];
    
    for (const [contentId, files] of this.livePhotoGroups) {
      const analysis = this._analyzeGroup(contentId, files);
      
      if (analysis.isComplete) {
        completeGroups.push(analysis);
        // REMOVE MOV files from complete Live Photo pairs
        const movFiles = files.filter(f => f.extension === '.mov');
        filesToRemove.push(...movFiles);
      } else {
        incompleteGroups.push(analysis);
      }
      
      // Also handle true duplicates (multiple pairs with same ContentIdentifier)
      if (analysis.hasDuplicates) {
        duplicateGroups.push(analysis);
        filesToRemove.push(...analysis.filesToRemove);
      }
    }
    
    return {
      completeGroups,
      incompleteGroups,
      duplicateGroups,
      filesToRemove,
      totalGroups: this.livePhotoGroups.size
    };
  }

  /**
   * Analyze a single group of files with the same ContentIdentifier
   * @param {string} contentId - Content identifier
   * @param {Array} files - Files in this group
   * @returns {object} Group analysis
   */
  _analyzeGroup(contentId, files) {
    const heicFiles = files.filter(f => f.extension === '.heic' || f.extension === '.heif');
    const movFiles = files.filter(f => f.extension === '.mov');
    
    // A complete Live Photo should have exactly 1 HEIC and 1 MOV
    const isComplete = heicFiles.length === 1 && movFiles.length === 1;
    const hasDuplicates = heicFiles.length > 1 || movFiles.length > 1;
    
    const filesToRemove = [];
    const filesToKeep = [];
    
    if (hasDuplicates) {
      // Keep the first (or best quality) file of each type, remove the rest
      if (heicFiles.length > 1) {
        const bestHeic = this._selectBestFile(heicFiles);
        filesToKeep.push(bestHeic);
        filesToRemove.push(...heicFiles.filter(f => f !== bestHeic));
      } else if (heicFiles.length === 1) {
        filesToKeep.push(heicFiles[0]);
      }
      
      if (movFiles.length > 1) {
        const bestMov = this._selectBestFile(movFiles);
        filesToKeep.push(bestMov);
        filesToRemove.push(...movFiles.filter(f => f !== bestMov));
      } else if (movFiles.length === 1) {
        filesToKeep.push(movFiles[0]);
      }
    } else {
      filesToKeep.push(...files);
    }
    
    return {
      contentId,
      files,
      heicCount: heicFiles.length,
      movCount: movFiles.length,
      isComplete,
      hasDuplicates,
      filesToKeep,
      filesToRemove,
      totalFiles: files.length
    };
  }

  /**
   * Select the best file to keep from duplicates
   * Prioritizes by file size (larger is usually better quality)
   * @param {Array} files - Array of duplicate files
   * @returns {object} Best file to keep
   */
  _selectBestFile(files) {
    if (files.length === 1) return files[0];
    
    // Sort by file size (descending) and creation date (newest first)
    return files.sort((a, b) => {
      // First priority: file size (larger is better)
      if (a.fileSize && b.fileSize) {
        const sizeDiff = parseInt(b.fileSize) - parseInt(a.fileSize);
        if (sizeDiff !== 0) return sizeDiff;
      }
      
      // Second priority: creation date (newer is better)
      if (a.creationDate && b.creationDate) {
        return new Date(b.creationDate) - new Date(a.creationDate);
      }
      
      // Fallback: alphabetical by filename
      return a.fileName.localeCompare(b.fileName);
    })[0];
  }

  /**
x   * Get concise summary of duplicate analysis
   * @param {object} analysisResults - Results from analyzeFiles
   * @returns {string} Formatted report
   */
  generateReport(analysisResults) {
    const { completeGroups, incompleteGroups, duplicateGroups, filesToRemove } = analysisResults;
    
    let report = chalk.bold('\n📊 ANALYSIS SUMMARY\n');
    report += '═'.repeat(30) + '\n';
    
    report += chalk.green(`✅ Complete Live Photos: ${completeGroups.length} (MOV files will be removed)\n`);
    report += chalk.yellow(`⚠️  Incomplete Live Photos: ${incompleteGroups.length}\n`);
    report += chalk.red(`🔄 True duplicates found: ${duplicateGroups.length} groups\n`);
    report += chalk.blue(`📁 Total files to be moved: ${filesToRemove.length}\n`);
    
    // Only show duplicate details if there are actual duplicates (not just Live Photo MOVs)
    if (duplicateGroups.length > 0) {
      report += chalk.gray(`\n💡 Use --verbose flag to see detailed duplicate group information\n`);
    }
    
    return report;
  }

  // Removed _getBaseFileName - no longer used since we only use ContentIdentifier matching

  /**
   * Find redundant MOV files based ONLY on ContentIdentifier matching
   * Only removes MOV files when we have DUPLICATE Live Photo components with same ContentIdentifier
   * @param {Map} filenameGroups - Map of base filename to files (not used)
   * @returns {Array} Array of redundant MOV files to remove
   */
  _findRedundantMovFiles(filenameGroups) {
    const redundantFiles = [];
    
    // NO filename-based matching - ONLY ContentIdentifier matching
    // This function now only handles Live Photo duplicates, not regular video/image pairs
    
    // The main duplicate detection is already handled in _analyzeGroups()
    // We don't add any additional "redundant" files based on filename similarity
    
    return redundantFiles;
  }

  /**
   * Check if a MOV file is part of a Live Photo pair
   * @param {object} movFile - MOV file metadata
   * @returns {boolean} True if part of Live Photo
   */
  _isPartOfLivePhoto(movFile) {
    if (!movFile.contentIdentifier || !movFile.isLivePhoto) {
      return false;
    }
    
    // Check if there's a corresponding HEIC file with the same ContentIdentifier
    const livePhotoGroup = this.livePhotoGroups.get(movFile.contentIdentifier);
    if (!livePhotoGroup) {
      return false;
    }
    
    const hasCorrespondingHeic = livePhotoGroup.some(file => 
      (file.extension === '.heic' || file.extension === '.heif') && 
      file.contentIdentifier === movFile.contentIdentifier
    );
    
    return hasCorrespondingHeic;
  }

  /**
   * Get list of files to remove with their full paths
   * @param {object} analysisResults - Results from analyzeFiles
   * @returns {Array} Array of file paths to remove
   */
  getFilesToRemove(analysisResults) {
    return analysisResults.filesToRemove.map(file => file.filePath);
  }

  // Removed _areCreationDatesClose - no longer used since we only use ContentIdentifier matching

  /**
   * Get list of file objects to remove (with metadata for descriptive naming)
   * @param {object} analysisResults - Results from analyzeFiles
   * @returns {Array} Array of file metadata objects to remove
   */
  getFileObjectsToRemove(analysisResults) {
    return analysisResults.filesToRemove;
  }
}

module.exports = DuplicateDetector;
