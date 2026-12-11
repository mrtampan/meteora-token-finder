import fs from "fs";
import { log } from "./logger.js";
import { repoPath } from "./repo-root.js";

const BLOCKLIST_FILE = repoPath("dev-blocklist.json");

function load() {
  if (!fs.existsSync(BLOCKLIST_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(BLOCKLIST_FILE, "utf8"));
  } catch (error) {
    log("dev_blocklist_error", `Invalid ${BLOCKLIST_FILE}: ${error.message}`);
    return {};
  }
}

export function isDevBlocked(devWallet) {
  if (!devWallet) return false;
  return !!load()[devWallet];
}

export function getBlockedDevs() {
  return load();
}
