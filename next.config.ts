import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hide the "N" development badge in the corner while running locally.
  devIndicators: false,
  experimental: {
    serverActions: {
      // Receipt uploads go through a Server Function (app/actions/expenses.ts):
      // 10 MB files plus multipart overhead. lib/storage/receipts.ts enforces 10 MB.
      bodySizeLimit: "11mb",
    },
    // proxy.ts buffers request bodies (default 10 MB); keep it above the upload limit.
    proxyClientMaxBodySize: "11mb",
  },
};

export default nextConfig;
