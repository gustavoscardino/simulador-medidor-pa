import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [tailwindcss()],
	server: {
		port: 3000,
	},
	optimizeDeps: {
		// Give the glTF loader’s lazy material imports stable development URLs.
		include: [
			"@babylonjs/core/Materials/PBR/pbrMaterial.pure.js",
			"@babylonjs/loaders/glTF/2.0/pbrMaterialLoadingAdapter.js",
		],
		exclude: ["@babylonjs/havok"],
	},
	build: {
		target: "esnext",
	},
});
