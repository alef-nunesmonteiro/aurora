import { t } from "@lingui/core/macro";

import { PageHead } from "~/components/PageHead";
import { McpConnect } from "./components/McpConnect";

/** Connecting Claude to Aurora (MCP), on a tab of its own so it's easy to find. */
export default function ConnectionsSettings() {
  return (
    <>
      <PageHead title={t`Settings | Connect to Claude`} />
      <McpConnect />
    </>
  );
}
