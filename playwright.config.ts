import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import { defineConfig, devices, type PlaywrightTestConfig } from "@playwright/test";

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const WEB_SERVER_TIMEOUT_MS = 60_000;
const WEB_SERVER_ENV: Record<string, string> = {
  VITE_BASE_PATH: "/",
  VITE_SUPABASE_URL: "http://127.0.0.1:54321",
  VITE_SUPABASE_ANON_KEY: "e2e-mock-anon-key",
  VITE_SUPABASE_STORAGE_BUCKET: "question-images",
};

function isPortOpen(port: number, host: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    const done = (open: boolean) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(500);
    socket.once("connect", () => done(true));
    socket.once("timeout", () => done(false));
    socket.once("error", () => done(false));
  });
}

async function waitForPort(
  port: number,
  host: string,
  timeoutMs: number,
  child: ChildProcess,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let exitedCode: number | null | undefined;
  child.once("exit", (code) => {
    exitedCode = code;
  });

  while (Date.now() < deadline) {
    if (exitedCode !== undefined) {
      throw new Error(`Vite webServer encerrou prematuramente com código ${String(exitedCode)}.`);
    }
    if (await isPortOpen(port, host)) {
      return;
    }
    await new Promise((r) => setTimeout(r, 100));
  }

  throw new Error(`Timeout aguardando Vite webServer em ${host}:${port}.`);
}

interface PlaywrightInternalPlugin {
  name: string;
  setup: () => Promise<void>;
  teardown: () => Promise<void>;
}

/**
 * No Windows em ambientes restritos/sandbox, o `taskkill` usado internamente pelo
 * `WebServerPlugin` do Playwright pode falhar e travar o teardown indefinidamente.
 * Este plugin inicia e encerra o Vite via `child.kill()` (Win32 TerminateProcess)
 * antes do `WebServerPlugin`, mantendo `reuseExistingServer` e o comportamento padrão
 * em Linux/macOS intactos.
 */
function createWindowsViteWebServerPlugin(): () => PlaywrightInternalPlugin {
  return () => {
    let serverProcess: ChildProcess | null = null;
    let stderrBuffer = "";

    return {
      name: "time-chamber:windows-vite-webserver",
      async setup() {
        const alreadyRunning = await isPortOpen(PORT, "127.0.0.1");
        if (alreadyRunning) {
          if (process.env.CI) {
            throw new Error(
              `${BASE_URL} já está em uso. Libere a porta ${PORT} antes de executar no CI.`,
            );
          }
          return;
        }

        const child = spawn(
          process.execPath,
          [
            "./node_modules/vite/bin/vite.js",
            "--host",
            "127.0.0.1",
            "--port",
            String(PORT),
            "--strictPort",
          ],
          {
            env: { ...process.env, ...WEB_SERVER_ENV },
            stdio: ["ignore", "pipe", "pipe"],
            windowsHide: true,
          },
        );
        serverProcess = child;
        child.stderr?.on("data", (chunk: Buffer) => {
          stderrBuffer += chunk.toString();
        });

        try {
          await waitForPort(PORT, "127.0.0.1", WEB_SERVER_TIMEOUT_MS, child);
        } catch (err) {
          child.kill();
          serverProcess = null;
          const detail = stderrBuffer.trim();
          throw new Error(
            detail
              ? `${err instanceof Error ? err.message : String(err)}\n${detail}`
              : err instanceof Error
                ? err.message
                : String(err),
          );
        }
      },
      async teardown() {
        const child = serverProcess;
        serverProcess = null;
        if (!child || child.exitCode !== null || child.killed) {
          return;
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 5000);
          child.once("close", () => {
            clearTimeout(timer);
            resolve();
          });
          child.kill();
        });
      },
    };
  };
}

type ConfigWithPlugins = PlaywrightTestConfig & {
  "@playwright/test"?: {
    plugins?: Array<() => PlaywrightInternalPlugin>;
  };
};

const config: ConfigWithPlugins = {
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: {
    command: `node ./node_modules/vite/bin/vite.js --host 127.0.0.1 --port ${PORT} --strictPort`,
    port: PORT,
    reuseExistingServer: process.platform === "win32" ? true : !process.env.CI,
    timeout: WEB_SERVER_TIMEOUT_MS,
    env: WEB_SERVER_ENV,
  },
  ...(process.platform === "win32"
    ? {
        "@playwright/test": {
          plugins: [createWindowsViteWebServerPlugin()],
        },
      }
    : {}),
};

export default defineConfig(config);
