#!/usr/bin/env node

const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const treeService = require('./src/services/treeService');

async function runCLI() {
    const args = process.argv.slice(2);
    
    // Fitur Help
    if (args.includes('-h') || args.includes('--help') || args.length === 0) {
        console.log(`
🌳 Project Tree Generator CLI 🌳

Penggunaan:
  tree-gen <path> [options]

Options:
  -h, --help       Tampilkan bantuan ini
  -o, --output     Simpan hasil ke nama file spesifik (default: tree.txt)
  -w, --watch      Pantau perubahan dan perbarui tree secara otomatis

Contoh:
  tree-gen .                          (Otomatis buat file 'tree.txt' di folder ini)
  tree-gen C:/Users/Name/project      (Otomatis buat file 'tree.txt' di folder tersebut)
  tree-gen . -o struktur.md           (Simpan dengan nama custom 'struktur.md')
  tree-gen . -w                       (Perbarui tree saat isi folder berubah)
        `);
        process.exit(0);
    }

    // Parse argumen
    let targetPath = '';
    let customOutputFile = '';
    const watchMode = args.includes('-w') || args.includes('--watch');
    
    for (let i = 0; i < args.length; i++) {
        if (args[i] === '-o' || args[i] === '--output') {
            customOutputFile = args[i + 1];
            i++; 
        } else if (!targetPath && !args[i].startsWith('-')) {
            targetPath = args[i];
        }
    }

    if (!targetPath) {
        console.error('❌ Error: Path direktori wajib diisi.');
        process.exit(1);
    }

    // Resolve path menjadi Absolute Path (Folder Target)
    const absolutePath = path.resolve(process.cwd(), targetPath);

    try {
        console.log(`\n🔄 Sedang memindai folder: ${absolutePath}...\n`);
        
        // 2. Tentukan nama dan lokasi file output
        // Jika user pakai -o, pakai nama itu. Jika tidak, default ke 'tree.txt' di dalam folder target
        const finalFilePath = customOutputFile 
            ? path.resolve(process.cwd(), customOutputFile) 
            : path.join(absolutePath, 'tree.txt');

        const generateAndSave = async () => {
            const treeResult = await treeService.generateTree(absolutePath);
            const currentResult = fs.existsSync(finalFilePath)
                ? fs.readFileSync(finalFilePath, 'utf8')
                : null;

            if (currentResult !== treeResult) {
                fs.writeFileSync(finalFilePath, treeResult, 'utf8');
            }

            console.log(`✅ SUKSES! File tree berhasil dibuat di:`);
            console.log(`   📄 ${finalFilePath}\n`);
            console.log('--- Preview Struktur Tree ---');
            console.log(treeResult);
        };

        await generateAndSave();

        if (watchMode) {
            await watchDirectory(absolutePath, finalFilePath, generateAndSave);
        }

    } catch (error) {
        console.error(`❌ Error: ${error.message}`);
        process.exit(1);
    }
}

async function watchDirectory(rootPath, outputPath, onChange) {
    const watchers = new Map();
    let updateTimer;
    let isUpdating = false;
    let updatePending = false;

    const syncWatchers = async () => {
        const directories = new Set();
        const pending = [rootPath];

        while (pending.length > 0) {
            const directory = pending.pop();
            directories.add(directory);

            const entries = await fsp.readdir(directory, { withFileTypes: true });
            for (const entry of entries) {
                if (entry.isDirectory() && !treeService.isIgnored(entry.name)) {
                    pending.push(path.join(directory, entry.name));
                }
            }
        }

        for (const [directory, watcher] of watchers) {
            if (!directories.has(directory)) {
                watcher.close();
                watchers.delete(directory);
            }
        }

        for (const directory of directories) {
            if (watchers.has(directory)) continue;

            const watcher = fs.watch(directory, (eventType, filename) => {
                if (filename != null &&
                    path.resolve(directory, filename.toString()) === outputPath) {
                    return;
                }

                clearTimeout(updateTimer);
                updateTimer = setTimeout(() => {
                    updateTimer = undefined;
                    updatePending = true;
                    void runUpdate();
                }, 100);
            });

            watcher.on('error', error => {
                console.error(`❌ Error saat memantau ${directory}: ${error.message}`);
                watcher.close();
                watchers.delete(directory);
            });
            watchers.set(directory, watcher);
        }
    };

    const runUpdate = async () => {
        if (isUpdating || !updatePending) return;
        isUpdating = true;
        updatePending = false;

        try {
            await syncWatchers();
            await onChange();
        } catch (error) {
            console.error(`❌ Gagal memperbarui tree: ${error.message}`);
        } finally {
            isUpdating = false;
            if (updatePending) void runUpdate();
        }
    };

    await syncWatchers();
    console.log(`👀 Memantau perubahan di ${rootPath} (Ctrl+C untuk berhenti)\n`);
}

runCLI();