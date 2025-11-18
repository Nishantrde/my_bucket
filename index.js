const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = 3777;
const UPLOAD_ROOT_DIR = 'uploads/'; // Root directory for all paths

// --- 1. Setup Storage (Multer Configuration) ---

// Configure how files are stored using disk storage
const storage = multer.diskStorage({
    // DESTINATION FUNCTION (Dynamic Path & Fail-Safe Folder Creation)
    destination: function (req, file, cb) {
        // 1. Get the desired path from the request body (e.g., 'path' field in the form)
        // Default to a 'default' folder if 'path' is missing or invalid
        let subPath = (req.body.path && typeof req.body.path === 'string' && req.body.path.trim()) ? req.body.path.trim() : 'default';
        
        // 2. Sanitize the path to prevent directory traversal issues (important security step)
        // This regex allows only alphanumeric characters, dashes, and underscores
        subPath = subPath.replace(/[^a-zA-Z0-9-_]/g, '');

        const finalDir = path.join(UPLOAD_ROOT_DIR, subPath);

        // 3. Create the folder if it doesn't exist (Fail-Safe Mechanism)
        fs.mkdir(finalDir, { recursive: true }, (err) => {
            if (err) {
                console.error(`Error creating directory ${finalDir}:`, err);
                return cb(err); // Pass error to Multer
            }
            // If the folder exists or was successfully created, proceed
            cb(null, finalDir);
        });
    },
    // FILENAME FUNCTION
    filename: function (req, file, cb) {
        // Define the file name: fieldname + timestamp + original extension
        const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
        cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
    }
});

// Initialize Multer with the storage configuration
const upload = multer({ storage: storage });

// --- 2. Middleware ---

// Ensure the root upload directory exists on server start
if (!fs.existsSync(UPLOAD_ROOT_DIR)) {
    fs.mkdirSync(UPLOAD_ROOT_DIR);
    console.log(`Created root directory: ${UPLOAD_ROOT_DIR}`);
}

// Serve static files from the current directory (for index.html)
app.use(express.static(__dirname));

// Serve files from the UPLOAD_ROOT_DIR under a special static prefix
app.use('/static/images', express.static(path.join(__dirname, UPLOAD_ROOT_DIR)));


// --- 3. Routes ---

// Default route - serve index.html
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

/**
 * POST /upload-images
 * Handles multiple file uploads ('image' is an array) and a 'path' field.
 */
// Use upload.array('image') to handle an array of files with the field name 'image'
app.post('/upload-images', upload.array('image', 10), (req, res) => { // Limit to 10 files
    // req.files contains an array of information about the processed files
    // req.body contains the text fields, including 'path'
    if (!req.files || req.files.length === 0) {
        return res.status(400).send('No images uploaded. Please ensure the field name is "image".');
    }

    const uploadedPath = req.files[0].destination.split(path.sep).pop(); // Extract the folder name
    
    // Success response
    res.status(200).json({
        message: `${req.files.length} images uploaded successfully.`,
        path_used: uploadedPath,
        files: req.files.map(file => ({
            original: file.originalname,
            saved_as: file.filename,
            size: file.size
        }))
    });
}, (error, req, res, next) => {
    // Multer error handling (e.g., file size limits, array count limit)
    res.status(400).send({ error: error.message });
});


/**
 * GET /photos/:path
 * Retrieves all photo filenames from a selected path.
 */
app.get('/photos/:path', (req, res) => {
    // Sanitize the path parameter again for security
    let subPath = req.params.path.replace(/[^a-zA-Z0-9-_]/g, '');
    const folderPath = path.join(UPLOAD_ROOT_DIR, subPath);

    if (!fs.existsSync(folderPath)) {
        return res.status(404).json({ error: `Path /${subPath} not found.` });
    }

    fs.readdir(folderPath, (err, files) => {
        if (err) {
            console.error('Error reading directory:', err);
            return res.status(500).json({ error: 'Failed to read folder contents.' });
        }

        // Filter out any hidden files or system files and map to URLs
        const photoList = files
            .filter(f => !f.startsWith('.') && /\.(jpe?g|png|gif|webp)$/i.test(f)) // Filter for common image extensions
            .map(filename => ({
                filename: filename,
                url: `/static/images/${subPath}/${filename}` // URL for client to access the image
            }));

        res.status(200).json({
            path: subPath,
            count: photoList.length,
            photos: photoList,
            message: `Found ${photoList.length} photos in /${subPath}.`
        });
    });
});


// --- 4. Start Server ---

app.listen(PORT, () => {
    console.log(`Express server running on http://localhost:${PORT}`);
    console.log(`Upload Images endpoint: POST http://localhost:${PORT}/upload-images (fields: 'path', 'image'[])`);
    console.log(`Get Photos endpoint: GET http://localhost:${PORT}/photos/:path`);
});

module.exports = app;