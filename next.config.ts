import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Markenbilder werden unverändert von den hinterlegten Gesellschafts- und
  // Verzeichnisquellen geladen; lokale Zielbilder werden direkt ausgeliefert.
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
