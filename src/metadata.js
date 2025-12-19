const { exiftool } = require('exiftool-vendored');
const path = require('path');
const chalk = require('chalk');

class MetadataExtractor {
  constructor() {
    this.exiftool = exiftool;
  }

  /**
   * Extract ContentIdentifier from HEIC or MOV file
   * @param {string} filePath - Path to the file
   * @returns {Promise<string|null>} ContentIdentifier or null if not found
   */
  async extractContentIdentifier(filePath) {
    try {
      const metadata = await this.exiftool.read(filePath);
      
      // Live Photos use ContentIdentifier to link HEIC and MOV files
      const contentId = metadata.ContentIdentifier || 
                       metadata.MediaGroupUUID || 
                       metadata.ContentID ||
                       metadata['Content Identifier'];
      
      if (contentId) {
        return contentId.toString();
      }
      
      return null;
    } catch (error) {
      console.warn(chalk.yellow(`⚠️  Could not read metadata from ${path.basename(filePath)}: ${error.message}`));
      return null;
    }
  }

  /**
   * Check if a file is a Live Photo component by examining metadata
   * @param {string} filePath - Path to the file
   * @returns {Promise<boolean>} True if file is part of a Live Photo
   */
  async isLivePhotoComponent(filePath) {
    try {
      const metadata = await this.exiftool.read(filePath);
      const ext = path.extname(filePath).toLowerCase();
      
      // HEIC files with ContentIdentifier are Live Photo stills
      if (ext === '.heic' || ext === '.heif') {
        return !!(metadata.ContentIdentifier || metadata.MediaGroupUUID);
      }
      
      // MOV files with specific Live Photo markers
      if (ext === '.mov') {
        const hasContentId = !!(metadata.ContentIdentifier || metadata.MediaGroupUUID);
        const hasLivePhotoMarker = !!(metadata.CreationDate && 
                                     (metadata.Make === 'Apple' || 
                                      metadata.Model?.includes('iPhone') ||
                                      metadata.Model?.includes('iPad')));
        
        return hasContentId && hasLivePhotoMarker;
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
      const metadata = await this.exiftool.read(filePath);
      const ext = path.extname(filePath).toLowerCase();
      const fileName = path.basename(filePath);
      
      return {
        filePath,
        fileName,
        extension: ext,
        contentIdentifier: metadata.ContentIdentifier || 
                          metadata.MediaGroupUUID || 
                          metadata.ContentID ||
                          metadata['Content Identifier'],
        creationDate: metadata.CreationDate || metadata.DateTimeOriginal,
        make: metadata.Make,
        model: metadata.Model,
        fileSize: metadata.FileSize,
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
   * Clean up resources
   */
  async cleanup() {
    try {
      await this.exiftool.end();
    } catch (error) {
      console.warn(chalk.yellow('Warning: Could not properly close exiftool'));
    }
  }
}

module.exports = MetadataExtractor;
