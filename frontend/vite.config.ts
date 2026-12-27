import { defineConfig, type Connect, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";

// "/" is the landing page (index.html). Every other page belongs to the app (app.html).
// frontend/vercel.json says the same thing for the live site.
function appPages(): Plugin {
  const rewrite = (server: { middlewares: Connect.Server }) => {
    server.middlewares.use((req, _res, next) => {
      const url = req.url?.split("?")[0] ?? "/";
      const wantsPage = req.headers.accept?.includes("text/html");
      if (wantsPage && url !== "/" && !url.startsWith("/api/") && !url.includes(".")) req.url = "/app.html";
      next();
    });
  };
  return {
    name: "app-pages",
    configureServer: rewrite,
    configurePreviewServer: rewrite,
  };
}

export default defineConfig({
  plugins: [react(), appPages()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      input: {
        landing: path.resolve(__dirname, "index.html"),
        app: path.resolve(__dirname, "app.html"),
      },
    },
  },
  server: {
    proxy: {
      // The browser tests run their own server on another port
      "/api": process.env.API_PROXY || "http://localhost:8000",
    },
  },
});
