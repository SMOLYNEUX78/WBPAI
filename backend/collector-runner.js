const { spawn } = require("child_process");
const path = require("path");
require("dotenv").config();

const backendDir = __dirname;
const enabledProcessNames = (process.env.COLLECTOR_PROCESSES || "")
  .split(",")
  .map((name) => name.trim())
  .filter(Boolean);

if (enabledProcessNames.length === 0) {
  console.error("Set COLLECTOR_PROCESSES explicitly for this tablet before starting collectors.");
  process.exit(1);
}

const allProcesses = [
  { name: "api", script: "server.js" },
  { name: "weather", script: "weather-handler.js" },
  { name: "mqtt", script: "mqtt-handler.js" },
  { name: "glow-api", script: "glow-api-handler.js" },
  { name: "carbon-savings", script: "carbon-savings-calculator.js", args: ["--schedule"] },
  { name: "dashboard-summary", script: "dashboard-summary-calculator.js", args: ["--schedule"] },
  { name: "milesight", script: "milesight-handler.js" },
  { name: "dyson", script: "dyson-handler.js" },
  { name: "thingsboard", script: "thingsboard-handler.js" },
  { name: "push-notifications", script: "push-notification-worker.js" },
];
const unknownProcessNames = enabledProcessNames.filter((name) =>
  !allProcesses.some((processConfig) => processConfig.name === name)
);
if (unknownProcessNames.length > 0) {
  console.error(`Unknown collector process(es): ${unknownProcessNames.join(", ")}`);
  process.exit(1);
}
const processes = allProcesses.filter((processConfig) =>
  enabledProcessNames.includes(processConfig.name)
);

if (processes.length === 0) {
  console.error(
    `[runner] No matching collectors for COLLECTOR_PROCESSES=${process.env.COLLECTOR_PROCESSES}`
  );
  process.exit(1);
}

console.log(
  `[runner] Starting collectors: ${processes
    .map((processConfig) => processConfig.name)
    .join(", ")}`
);

const runningChildren = new Map();
let stopping = false;

const startProcess = ({ name, script, args = [] }) => {
  const scriptPath = path.join(backendDir, script);

  const child = spawn(process.execPath, [scriptPath, ...args], {
    cwd: backendDir,
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  runningChildren.set(name, child);

  child.stdout.on("data", (chunk) => {
    process.stdout.write(`[${name}] ${chunk}`);
  });

  child.stderr.on("data", (chunk) => {
    process.stderr.write(`[${name}] ${chunk}`);
  });

  child.on("exit", (code, signal) => {
    runningChildren.delete(name);

    if (stopping) {
      return;
    }

    console.warn(
      `[runner] ${name} exited with code ${code ?? "null"} signal ${
        signal || "none"
      }; restarting in 5s`
    );

    setTimeout(() => {
      if (!stopping) {
        startProcess({ name, script, args });
      }
    }, 5000);
  });
};

const stopAll = (signal) => {
  stopping = true;
  console.log(`[runner] Received ${signal}; stopping child processes.`);

  for (const child of runningChildren.values()) {
    child.kill("SIGTERM");
  }

  setTimeout(() => process.exit(0), 1000);
};

for (const processConfig of processes) {
  startProcess(processConfig);
}

process.on("SIGINT", () => stopAll("SIGINT"));
process.on("SIGTERM", () => stopAll("SIGTERM"));
