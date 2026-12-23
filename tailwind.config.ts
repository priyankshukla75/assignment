import type { Config } from "tailwindcss"

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
            colors: {
        primary: "#0B1C3D",
        secondary: "#336699",
        accent: "#FF5733",
      },
    },
  },
  plugins: [],
}

export default config
