import type { ReactNode } from "react";
import { t } from "@lingui/core/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  HiOutlineCheck,
  HiOutlineClipboard,
  HiOutlineExclamationTriangle,
  HiOutlineInformationCircle,
  HiOutlineKey,
  HiOutlineLink,
} from "react-icons/hi2";

import { authClient } from "@kan/auth/client";

import Button from "~/components/Button";
import { useClipboard } from "~/hooks/useClipboard";
import { twMerge } from "~/utils/twMerge";

const MCP_PATH = "/api/v1/mcp";

type Where = "desktop" | "code" | "web";

/** The window's address doesn't change under the page. */
const noSubscribe = () => () => undefined;
type ServerState = "checking" | "up" | "down";

/** A value to copy: monospace, scrolls sideways, a Copy button on the right. */
function CopyBox({
  value,
  label,
  block = false,
}: {
  value: string;
  label: string;
  block?: boolean;
}) {
  const { copy, copied } = useClipboard({ timeout: 1500 });
  return (
    <div
      className={twMerge(
        "relative flex gap-2 rounded-lg bg-light-200 font-mono text-xs text-neutral-900 dark:bg-dark-200 dark:text-dark-1000",
        block ? "items-start p-3 pr-24" : "items-center py-2 pr-2 pl-3",
      )}
    >
      {block ? (
        <pre className="m-0 min-w-0 flex-1 overflow-x-auto leading-relaxed whitespace-pre">
          {value}
        </pre>
      ) : (
        <span className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap">
          {value}
        </span>
      )}
      <button
        type="button"
        onClick={() => copy(value)}
        aria-label={copied ? t`Copied` : t`Copy ${label}`}
        className={twMerge(
          "inline-flex flex-none items-center gap-1 rounded-md bg-light-300 px-2 py-1 font-sans font-medium text-light-900 transition-colors hover:text-neutral-900 dark:bg-dark-300 dark:text-dark-900 dark:hover:text-dark-1000",
          block && "absolute top-2 right-2",
          copied && "text-green-600 dark:text-green-400",
        )}
      >
        {copied ? (
          <HiOutlineCheck className="h-3.5 w-3.5" />
        ) : (
          <HiOutlineClipboard className="h-3.5 w-3.5" />
        )}
        {copied ? t`Copied` : t`Copy`}
      </button>
    </div>
  );
}

function Note({
  tone,
  children,
}: {
  tone: "warning" | "info";
  children: ReactNode;
}) {
  const Icon =
    tone === "warning"
      ? HiOutlineExclamationTriangle
      : HiOutlineInformationCircle;
  return (
    <p
      className={twMerge(
        "mt-2.5 flex gap-2 rounded-lg px-3 py-2.5 text-xs",
        tone === "warning"
          ? "bg-amber-500/10 text-amber-700 dark:text-amber-300"
          : "bg-blue-500/10 text-blue-700 dark:text-blue-300",
      )}
    >
      <Icon className="mt-px h-4 w-4 flex-none" />
      <span>{children}</span>
    </p>
  );
}

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="grid grid-cols-[28px_minmax(0,1fr)] gap-3 border-t border-light-300 py-4 dark:border-dark-300">
      <span
        aria-hidden="true"
        className="grid h-[26px] w-[26px] place-items-center rounded-full bg-light-200 text-xs font-bold text-light-900 dark:bg-dark-200 dark:text-dark-900"
      >
        {n}
      </span>
      <div className="min-w-0">
        <h3 className="mt-0.5 mb-1 text-sm font-medium text-neutral-900 dark:text-dark-1000">
          {title}
        </h3>
        {children}
      </div>
    </li>
  );
}

type DesktopStatus = "missing" | "configured" | "not_configured" | "invalid";

/**
 * In the Aurora app: one button that makes a key and writes the connection
 * into Claude Desktop's config, so nobody edits JSON by hand.
 */
function ConfigureClaudeDesktop({
  url,
  makeKey,
}: {
  url: string;
  makeKey: () => Promise<string | null>;
}) {
  const bridge =
    typeof window === "undefined"
      ? undefined
      : window.auroraDesktop?.claudeDesktop;
  const [status, setStatus] = useState<DesktopStatus | null>(null);
  const [result, setResult] = useState<"done" | "invalid" | "failed" | null>(
    null,
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void bridge?.status().then(setStatus);
  }, [bridge]);

  if (!bridge) return null;

  const run = async () => {
    setBusy(true);
    setResult(null);
    try {
      const key = await makeKey();
      if (!key) return setResult("failed");
      const answer = await bridge.configure(url, key);
      setResult(answer.ok ? "done" : answer.reason);
      if (answer.ok) setStatus("configured");
    } catch {
      setResult("failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-4 rounded-lg bg-light-200 p-3 dark:bg-dark-200">
      <p className="text-sm font-medium text-neutral-900 dark:text-dark-1000">
        {status === "configured"
          ? t`Claude Desktop already has Aurora`
          : t`Configure it for me`}
      </p>
      <p className="mt-0.5 mb-2.5 max-w-[560px] text-xs text-light-900 dark:text-dark-900">
        {status === "configured"
          ? t`If Claude doesn't see Aurora, configure it again: a new key replaces the old one.`
          : t`Aurora creates a key and writes the connection into Claude Desktop. Your other settings there stay as they are.`}
      </p>
      <Button size="sm" isLoading={busy} onClick={() => void run()}>
        {status === "configured"
          ? t`Configure again`
          : t`Configure Claude Desktop`}
      </Button>
      {result === "done" && (
        <Note tone="info">
          {t`Done. Quit Claude Desktop completely (also from the tray) and open it again: Aurora shows up among its tools.`}
        </Note>
      )}
      {result === "invalid" && (
        <Note tone="warning">
          {t`Claude Desktop's config file has an error, so Aurora didn't touch it. Fix it or use the steps below.`}
        </Note>
      )}
      {result === "failed" && (
        <Note tone="warning">
          {t`It didn't work this time. Try again, or use the steps below.`}
        </Note>
      )}
      {status === "missing" && (
        <Note tone="info">
          {t`Claude Desktop doesn't seem to be installed yet. Install it from claude.ai/download, then come back.`}
        </Note>
      )}
    </div>
  );
}

const code =
  "rounded bg-light-200 px-1.5 py-px font-mono text-xs text-neutral-900 dark:bg-dark-200 dark:text-dark-1000";

/**
 * How to connect Claude (Desktop, Code) to this app's MCP server: the
 * address, a key made for it, and the snippet for each place, ready to copy.
 */
export function McpConnect() {
  const queryClient = useQueryClient();
  // The address is this window's own, read in the browser only, so the page
  // the server sent and the one the browser shows agree.
  const origin = useSyncExternalStore(
    noSubscribe,
    () => window.location.origin,
    () => "",
  );
  const [server, setServer] = useState<ServerState>("checking");
  const [key, setKey] = useState<string | null>(null);
  const [where, setWhere] = useState<Where>("desktop");

  // The server is checked for real: any answer (even "sign in first")
  // means it's up.
  useEffect(() => {
    if (!origin) return;
    const controller = new AbortController();
    fetch(`${origin}${MCP_PATH}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      signal: controller.signal,
    })
      .then((response) => setServer(response.status < 500 ? "up" : "down"))
      .catch(() => {
        if (!controller.signal.aborted) setServer("down");
      });
    return () => controller.abort();
  }, [origin]);

  const createKey = useMutation({
    mutationFn: () =>
      authClient.apiKey.create({ name: "Claude", prefix: "kan_" }),
    onSuccess: ({ data }) => {
      void queryClient.invalidateQueries({ queryKey: ["apiKeys"] });
      if (data?.key) setKey(data.key);
    },
  });
  /** The key made on this page, or a new one. */
  const makeKey = async () =>
    key ?? (await createKey.mutateAsync()).data?.key ?? null;

  const url = `${origin}${MCP_PATH}`;
  // Stands in for the key until one is created on this page.
  const secret = key ?? t`YOUR_KEY`;
  const desktop = JSON.stringify(
    {
      mcpServers: {
        aurora: {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            url,
            "--header",
            "Authorization:${AURORA_AUTH}",
          ],
          env: { AURORA_AUTH: `Bearer ${secret}` },
        },
      },
    },
    null,
    2,
  );
  const claudeCode = `claude mcp add --transport http aurora ${url} --header "Authorization: Bearer ${secret}"`;

  const tabs: { key: Where; label: string }[] = [
    { key: "desktop", label: "Claude Desktop" },
    { key: "code", label: "Claude Code" },
    { key: "web", label: t`claude.ai in the browser` },
  ];

  return (
    <section aria-labelledby="mcp-title" className="mb-8">
      <div className="flex flex-wrap items-center gap-2 py-3">
        <HiOutlineLink className="h-5 w-5 text-light-900 dark:text-dark-900" />
        <h2
          id="mcp-title"
          className="text-sm font-medium text-neutral-900 dark:text-dark-1000"
        >
          {t`Connect to Claude (MCP)`}
        </h2>
        <span
          role="status"
          className={twMerge(
            "ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
            server === "up" &&
              "bg-green-500/10 text-green-700 dark:text-green-400",
            server === "down" &&
              "bg-amber-500/10 text-amber-700 dark:text-amber-300",
            server === "checking" && "text-light-900 dark:text-dark-900",
          )}
        >
          <span
            aria-hidden="true"
            className={twMerge(
              "h-1.5 w-1.5 rounded-full",
              server === "up"
                ? "bg-green-500"
                : server === "down"
                  ? "bg-amber-500"
                  : "bg-light-600 dark:bg-dark-600",
            )}
          />
          {server === "up"
            ? t`Server running`
            : server === "down"
              ? t`Server not answering`
              : t`Checking the server`}
        </span>
      </div>
      <p className="mb-2 max-w-[560px] text-xs text-pretty text-light-900 dark:text-dark-900">
        {t`With this, the Claude you use every day reads and changes your cards: "what do I have today?", "move the late ones to tomorrow", "find duplicate cards". It runs on your Claude plan, at no extra cost in Aurora.`}
      </p>

      <ol>
        <Step n={1} title={t`Server address`}>
          <p className="mb-2 text-xs text-light-900 dark:text-dark-900">
            {t`This is where Claude talks to Aurora.`}
          </p>
          <CopyBox value={url} label={t`the address`} />
        </Step>

        <Step n={2} title={t`A key for Claude`}>
          <p className="mb-2 max-w-[560px] text-xs text-light-900 dark:text-dark-900">
            {t`Create a key just for this. It gives Claude the same access you have; delete it any time in Settings, API, and Claude loses access at once.`}
          </p>
          <Button
            size="sm"
            variant="secondary"
            iconLeft={<HiOutlineKey className="h-4 w-4" />}
            isLoading={createKey.isPending}
            onClick={() => createKey.mutate()}
          >
            {key ? t`Create another key` : t`Create a key for Claude`}
          </Button>
          {key && (
            <Note tone="info">
              {t`Key created. It shows only now: it's already in the snippets below, so copy them before leaving this page.`}
            </Note>
          )}
          {createKey.isError && (
            <Note tone="warning">
              {t`The key couldn't be created. Try again, or create one in Settings, API.`}
            </Note>
          )}
        </Step>

        <Step n={3} title={t`Where you use Claude`}>
          <div
            role="tablist"
            aria-label={t`Where you use Claude`}
            className="mb-3 inline-flex flex-wrap gap-0.5 rounded-lg bg-light-200 p-0.5 dark:bg-dark-200"
          >
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                id={`mcp-tab-${tab.key}`}
                aria-selected={where === tab.key}
                aria-controls={`mcp-panel-${tab.key}`}
                onClick={() => setWhere(tab.key)}
                className={twMerge(
                  "rounded-md px-3 py-1.5 text-xs font-medium text-light-900 transition-colors hover:text-neutral-900 dark:text-dark-900 dark:hover:text-dark-1000",
                  where === tab.key &&
                    "bg-light-50 text-neutral-900 shadow-sm dark:bg-dark-300 dark:text-dark-1000",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {where === "desktop" && (
            <div
              role="tabpanel"
              id="mcp-panel-desktop"
              aria-labelledby="mcp-tab-desktop"
            >
              <ConfigureClaudeDesktop url={url} makeKey={makeKey} />
              <ol className="mb-3 ml-4 list-decimal space-y-1 text-xs text-light-900 dark:text-dark-900">
                <li>
                  {t`In Claude Desktop, open Settings, Developer, Edit config. The file is`}{" "}
                  <code className={code}>
                    %APPDATA%\Claude\claude_desktop_config.json
                  </code>
                  .
                </li>
                <li>
                  {t`Paste the snippet below inside`}{" "}
                  <code className={code}>mcpServers</code> {t`and save.`}
                </li>
                <li>{t`Quit and reopen Claude Desktop. Aurora shows up among its tools.`}</li>
              </ol>
              <CopyBox value={desktop} label={t`the snippet`} block />
              <Note tone="warning">
                {t`It needs Node.js installed (the snippet runs npx mcp-remote), and Aurora open so Claude can reach it.`}
              </Note>
            </div>
          )}

          {where === "code" && (
            <div
              role="tabpanel"
              id="mcp-panel-code"
              aria-labelledby="mcp-tab-code"
            >
              <ol className="mb-3 ml-4 list-decimal space-y-1 text-xs text-light-900 dark:text-dark-900">
                <li>{t`Run the command below once, in a terminal.`}</li>
                <li>
                  {t`Open Claude Code and type`}{" "}
                  <code className={code}>/mcp</code>
                  {t`: Aurora shows as connected.`}
                </li>
              </ol>
              <CopyBox value={claudeCode} label={t`the command`} block />
            </div>
          )}

          {where === "web" && (
            <div
              role="tabpanel"
              id="mcp-panel-web"
              aria-labelledby="mcp-tab-web"
            >
              <Note tone="warning">
                {t`claude.ai runs in the cloud and can't reach the Aurora on your computer (localhost). To use Aurora in the browser or on your phone, it has to be at a public HTTPS address. Until then, use Claude Desktop or Claude Code.`}
              </Note>
            </div>
          )}
        </Step>

        <Step n={4} title={t`Try it`}>
          <p className="mb-2 text-xs text-light-900 dark:text-dark-900">
            {t`Ask Claude, for example:`}
          </p>
          <ul className="flex flex-wrap gap-1.5">
            {[
              t`"what do I have today in Aurora?"`,
              t`"which cards are late?"`,
              t`"find duplicate cards"`,
            ].map((example) => (
              <li
                key={example}
                className="rounded-full bg-light-200 px-3 py-1 text-xs text-neutral-900 dark:bg-dark-200 dark:text-dark-1000"
              >
                {example}
              </li>
            ))}
          </ul>
        </Step>
      </ol>
    </section>
  );
}
