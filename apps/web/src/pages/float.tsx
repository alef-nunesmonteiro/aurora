import dynamic from "next/dynamic";

/**
 * The desktop app's floating window (apps/desktop): a small island of
 * Aurora over other apps. Transparent around the island, client only.
 */
const FloatView = dynamic(() => import("~/views/float"), { ssr: false });

export default function FloatPage() {
  return (
    <>
      <style jsx global>{`
        html,
        body,
        #__next {
          background: transparent !important;
          overflow: hidden;
        }
        html::before,
        html::after {
          display: none !important;
        }
      `}</style>
      <FloatView />
    </>
  );
}
