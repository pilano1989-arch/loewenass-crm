"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Download, MoreVertical, Share2, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { recordClientActivity } from "./audit-client";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

export default function InstallApp() {
  const [promptEvent, setPromptEvent] = useState<InstallPromptEvent | null>(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    let active = true;
    const nav = navigator as Navigator & { standalone?: boolean };
    const standalone = window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
    queueMicrotask(() => {
      if (!active) return;
      setInstalled(standalone);
      setIsIOS(/iphone|ipad|ipod/i.test(navigator.userAgent));
    });

    const handlePrompt = (event: Event) => {
      event.preventDefault();
      setPromptEvent(event as InstallPromptEvent);
    };
    const handleInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
      void recordClientActivity("app_installed");
    };

    window.addEventListener("beforeinstallprompt", handlePrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      active = false;
      window.removeEventListener("beforeinstallprompt", handlePrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, []);

  const install = async () => {
    if (!promptEvent) {
      setInstructionsOpen(true);
      return;
    }
    await promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice.outcome === "accepted") setInstalled(true);
    setPromptEvent(null);
  };

  if (installed) {
    return (
      <div className="hidden items-center gap-2 rounded-full bg-[#eef3f9] px-3 py-2 text-xs font-semibold text-[#2c4b73] sm:flex">
        <CheckCircle2 className="size-4" /> App installiert
      </div>
    );
  }

  return (
    <>
      <Button onClick={install} aria-label="App installieren" size="sm" className="rounded-full bg-brand-action text-[#052d58] hover:bg-brand-action-hover">
        <Download /> <span className="hidden sm:inline">App installieren</span>
      </Button>
      <Dialog open={instructionsOpen} onOpenChange={setInstructionsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#092e5d]"><Smartphone className="size-5 text-[#2c4b73]" /> LöwenAss-App installieren</DialogTitle>
            <DialogDescription>App auf dem Startbildschirm installieren.</DialogDescription>
          </DialogHeader>
          {isIOS ? (
            <ol className="install-steps">
              <li><span><Share2 /></span><div><strong>Teilen öffnen</strong><p>Tippe in Safari unten auf das Teilen-Symbol.</p></div></li>
              <li><span>+</span><div><strong>Zum Home-Bildschirm</strong><p>Wähle „Zum Home-Bildschirm“ aus.</p></div></li>
              <li><span><CheckCircle2 /></span><div><strong>Hinzufügen</strong><p>Bestätige oben rechts mit „Hinzufügen“.</p></div></li>
            </ol>
          ) : (
            <ol className="install-steps">
              <li><span><MoreVertical /></span><div><strong>Browsermenü öffnen</strong><p>Öffne das Menü deines Browsers.</p></div></li>
              <li><span><Download /></span><div><strong>App installieren</strong><p>Wähle „App installieren“ oder „Zum Startbildschirm hinzufügen“.</p></div></li>
              <li><span><CheckCircle2 /></span><div><strong>Installation bestätigen</strong><p>Danach erscheint das LöwenAss-Signet als App-Icon.</p></div></li>
            </ol>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
