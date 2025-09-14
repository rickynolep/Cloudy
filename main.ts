// Cloudy v1.0

import { createWriteStream, renameSync, readdirSync, statSync, unlinkSync } from "fs";
import cliprogress from "cli-progress";
import zip from "adm-zip";
import { spawn } from "child_process";

let update: boolean = false;
let indexPath: string = "";
let folder: number[] = [];
const spinnerFrames = ["|", "/", "-", "\\"];
const repo = "https://github.com/rickynolep/Rainy";

const pad = (num: string | number) => num.toString().padStart(2, '0');
function compare(v1: number, v2: number): number {
  if (v1 > v2) return 1;
  if (v1 < v2) return -1;
  return 0;
}
function startSpinner(message: string) {
  let i = 0;
  process.stdout.write(message + " ");
  const interval = setInterval(() => {
    process.stdout.write("\r[" + spinnerFrames[i % spinnerFrames.length] + "] " + message);
    i++;
  }, 100);
  return interval;
}
function stopSpinner(interval: NodeJS.Timeout, message: string) {
  clearInterval(interval);
  process.stdout.write("\r" + message + "\n");
}
function numberToVersionString(num: number): string {
  const str = num.toString().padStart(7, '0'); // pastikan ada 7 digit

  const part1 = parseInt(str.slice(0, 1), 10);
  const part2 = parseInt(str.slice(1, 3), 10);
  const part3 = parseInt(str.slice(3, 5), 10);
  const part4 = parseInt(str.slice(5, 7), 10);

  return [part1, part2, part3, part4].join('.');
}

async function updater(release: any, repoVersion: string) {
    const downloadUrl = release.zipball_url;
    const zipResponse = await fetch(downloadUrl);
    if (!zipResponse.ok) throw new Error(`Failed to download ZIP: ${zipResponse.status}`);

    const zipPath = `./rainy_${repoVersion}.zip`;
    const fileStream = createWriteStream(zipPath);

    const contentLength = zipResponse.headers.get("content-length");
    let bar1: cliprogress.SingleBar | null = null;
    let spinner: NodeJS.Timeout | null = null;

    if (contentLength) {
        const total = parseInt(contentLength, 10);
        const opt = {
        format: 'Downloading {bar} {percentage}%',
        barCompleteChar: '\u2588',
        barIncompleteChar: '\u2591',
        hideCursor: true,
        };
        bar1 = new cliprogress.SingleBar(opt);
        bar1.start(total, 0);
    } else {
        spinner = startSpinner("Downloading...");
    }

    let receivedLength = 0;
    const reader = zipResponse.body!.getReader();

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
        fileStream.write(value);
        receivedLength += value.length;
        if (bar1) bar1.update(receivedLength);
        }
    }

    await new Promise<void>((resolve, reject) => {
        fileStream.end(() => resolve());
        fileStream.on('error', reject);
    });

    if (bar1) bar1.stop();
    if (spinner) stopSpinner(spinner, "Download complete.");

    console.log(`Importing Rainy ${repoVersion}...`);

    const zipFile = new zip(zipPath);
    zipFile.extractAllTo("./", true);

    try {
        renameSync(zipFile.getEntries()[0].entryName, `Rainy ${repoVersion}`);
    } catch (error) {
        console.error("Rename failed:", error);
    }

    try {
        unlinkSync(zipPath);
    } catch (error) {
        console.error("Failed to delete zip:", error);
    }

    console.log("Import complete.");
    console.log(`Rainy ${repoVersion} has been installed!`);
}



async function repoCheck() {
  folder = []; // reset folder setiap kali check

  const apiUrl = repo.replace("github.com", "api.github.com/repos");
  const res = await fetch(`${apiUrl}/releases/latest`);
  if (!res.ok) throw new Error(`Failed to fetch latest release: ${res.status}`);

  const release = await res.json();
  const repoTag: string = release.tag_name;
  const repoVersion = repoTag.match(/v(\d+)\.(\d+)\.(\d+)\.(\d+)/);
  if (!repoVersion) {
    console.log("Repository contains invalid version number");
    return;
  }

  const repoLatestNumber = +repoVersion.slice(1, 5).map(pad).join('');

  const list = readdirSync('./');
  const folders = list.filter(name => statSync(name).isDirectory() && name.startsWith('Rainy '));

  if (folders.length === 0) {
    console.log("Installing Rainy...");
    update = true; // set update true karena akan melakukan update
    await updater(release, repoTag);
    indexPath = `./Rainy ${repoTag}/src/index.ts`;
  } else {
    for (const name of folders) {
      const match = name.match(/v(\d+)\.(\d+)\.(\d+)\.(\d+)/);
      if (match) {
        const localVersionNumber = +match.slice(1, 5).map(pad).join('');
        folder.push(localVersionNumber);
      }
    }

    const localLatest = folder.reduce((a, b) => (a > b ? a : b), 0);
    const comparation = compare(localLatest, repoLatestNumber);

    if (comparation === -1 && !update) {
      update = true; // Jangan lupa set update true
      console.log("Rainy v" + numberToVersionString(localLatest));
      console.log(`Updating to ${repoTag}...`);
      await updater(release, repoTag);
      indexPath = `./Rainy ${repoTag}/src/index.ts`;
    } else if (comparation === 1) {
      console.log(`Warning: You are using unofficial or future development version.`);
      const latestFolder = folders.find(name => {
        const match = name.match(/v(\d+)\.(\d+)\.(\d+)\.(\d+)/);
        if (!match) return false;
        const verNum = +match.slice(1, 5).map(pad).join('');
        return verNum === localLatest;
      });
      indexPath = `./${latestFolder}/src/index.ts`;
    } else {
      indexPath = `./Rainy ${repoTag}/src/index.ts`;
    }
  }
}


function execTsFile(path: string) {
    const proc = spawn('bun', ['run', path], { stdio: 'inherit' });
    proc.on('close', (code) => {
        console.log(`Process exited with code ${code}`);
    });
}

repoCheck()
    .then(() => {
        if (!indexPath) 
        throw new Error("No valid index path to execute");
        execTsFile(indexPath);
    }).catch(console.error);