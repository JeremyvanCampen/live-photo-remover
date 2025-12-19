
# Live Photo Cleaner

A powerful Node.js tool to efficiently remove duplicate Live Photos from large directories. Perfect for cleaning up photo libraries with thousands of HEIC and MOV files.

## 🎯 What It Does

- **Scans large directories** (1-2TB+) efficiently for HEIC and MOV files
- **Identifies Live Photos** by analyzing metadata and ContentIdentifier links
- **Detects duplicates** within Live Photo groups
- **Safely moves duplicates** to a separate folder instead of deleting
- **Cross-platform** support (macOS and Windows)
- **Dry-run mode** to preview changes before execution
- **Manifest files** for tracking and restoring moved files

## 🚀 Quick Start

### Prerequisites

- **Node.js** 14+ installed on your system
- **ExifTool** installed and accessible in PATH

#### Installing ExifTool

**macOS:**
```bash
# Using Homebrew
brew install exiftool

# Using MacPorts
sudo port install p5.34-image-exiftool
```

**Windows:**
1. Download ExifTool from [https://exiftool.org/](https://exiftool.org/)
2. Extract and add to your PATH, or place in the same directory as the script

### Installation

1. **Clone or download this repository**
```bash
git clone <repository-url>
cd live-photo-cleaner
```

2. **Install dependencies**
```bash
npm install
```

3. **Make the script executable** (macOS/Linux)
```bash
chmod +x src/index.js
```

## 📖 Usage

### Basic Usage

```bash
# Dry run (preview only - recommended first)
node src/index.js /path/to/photos --dry-run

# Actually move duplicate files
node src/index.js /path/to/photos

# Auto mode (no confirmation prompts)
node src/index.js /path/to/photos --auto
```

### Command Options

```bash
Usage: live-photo-cleaner [options] <directory>

Arguments:
  directory                    Directory to scan for duplicate Live Photos

Options:
  -V, --version               Display version number
  -d, --dry-run               Preview changes without actually moving files
  -a, --auto                  Run automatically without confirmation prompts
  -o, --output-folder <name>  Name of folder to move duplicates to (default: "removed_live_photos")
  -t, --timestamp             Create timestamped subfolder in output directory (default: true)
  -m, --manifest              Create a manifest file for moved files (default: true)
  -v, --verbose               Show detailed error information
  -h, --help                  Display help for command
```

### Examples

```bash
# Preview what would be moved
node src/index.js ~/Pictures --dry-run

# Move duplicates to custom folder
node src/index.js ~/Pictures --output-folder "duplicates"

# Run without timestamp subfolder
node src/index.js ~/Pictures --no-timestamp

# Verbose output for debugging
node src/index.js ~/Pictures --verbose
```

### Restoring Files

If you need to restore moved files:

```bash
# Restore using manifest file
node src/index.js restore /path/to/manifest.json
```

## 🔍 How It Works

### Live Photo Detection

Live Photos consist of two files:
- **HEIC file**: The still image
- **MOV file**: The short video

Both files share a unique `ContentIdentifier` in their metadata that links them together.

### Duplicate Detection Logic

1. **Scan** directory recursively for HEIC and MOV files
2. **Extract metadata** using ExifTool to find ContentIdentifier
3. **Group files** by ContentIdentifier 
4. **Identify duplicates**: Groups with more than one HEIC or MOV file
5. **Select best file** to keep (largest file size, newest date)
6. **Move duplicates** to designated folder

### Safety Features

- **Never deletes files** - only moves them to a separate folder
- **Dry-run mode** to preview all changes
- **Manifest files** track all moved files for easy restoration
- **Batch processing** to handle large directories efficiently
- **Error handling** continues processing even if individual files fail

## 📁 Output Structure

```
your-photos-directory/
├── IMG_1234.HEIC          # Kept (best quality)
├── IMG_1234.MOV           # Kept (paired with HEIC)
├── other-photos...
└── removed_live_photos/   # Created by the tool
    └── 2024-01-15/        # Timestamp folder
        ├── IMG_1234_1.HEIC    # Duplicate HEIC
        ├── IMG_1234_2.HEIC    # Another duplicate
        └── manifest.json      # Tracking file
```

## 🛠️ Building Executables

Create standalone executables that don't require Node.js:

```bash
# Install pkg globally
npm install -g pkg

# Build for current platform
npm run build

# Manual build for specific platforms
pkg . --targets node18-macos-x64 --out-path bin
pkg . --targets node18-win-x64 --out-path bin
```

This creates executables in the `bin/` folder that users can run directly.

## 🧪 Testing

Always test on a small subset of your photos first:

1. **Create a test folder** with a few Live Photos and some duplicates
2. **Run with --dry-run** to see what would be moved
3. **Run normally** to test the actual moving
4. **Verify results** and test restoration if needed

## ⚠️ Important Notes

### Before Running

- **Backup your photos** before running on important directories
- **Test on a small folder** first to understand the behavior
- **Use --dry-run** to preview changes before actual execution

### Performance

- Optimized for **large directories** (1-2TB+)
- Processes files in **batches** to manage memory
- Uses **async operations** for maximum efficiency
- **Progress indicators** show current status

### Limitations

- Requires **ExifTool** to be installed
- Only processes **HEIC and MOV** files
- Depends on **metadata integrity** (corrupted metadata may cause issues)
- **Cross-platform paths** handled automatically

## 🐛 Troubleshooting

### Common Issues

**"ExifTool not found"**
- Install ExifTool and ensure it's in your PATH
- On Windows, try placing exiftool.exe in the same directory

**"Permission denied"**
- Run with appropriate permissions
- Check that target directory is writable

**"Out of memory"**
- The tool processes files in batches, but very large directories may still cause issues
- Try processing subdirectories separately

**"Metadata extraction failed"**
- Some files may have corrupted metadata
- The tool will skip these files and continue processing

### Getting Help

1. Run with `--verbose` flag for detailed error information
2. Check that ExifTool is properly installed
3. Verify file permissions on target directory
4. Test with a smaller directory first

## 📄 License

MIT License - feel free to modify and distribute.

## 🤝 Contributing

Contributions welcome! Please:

1. Test thoroughly on your own photo collections
2. Add appropriate error handling
3. Update documentation for new features
4. Follow the existing code style

---

**⚠️ Always backup your photos before running this tool!**
