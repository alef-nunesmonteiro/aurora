import type { NextPageWithLayout } from "~/pages/_app";
import { getDashboardLayout } from "~/components/Dashboard";
import Popup from "~/components/Popup";
import { SettingsLayout } from "~/components/SettingsLayout";
import ConnectionsSettings from "~/views/settings/ConnectionsSettings";

const ConnectionsSettingsPage: NextPageWithLayout = () => {
  return (
    <SettingsLayout currentTab="connections">
      <ConnectionsSettings />
      <Popup />
    </SettingsLayout>
  );
};

ConnectionsSettingsPage.getLayout = (page) => getDashboardLayout(page);

export default ConnectionsSettingsPage;
