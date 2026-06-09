/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        thought: "#3b82f6",
        toolcall: "#f59e0b",
        result: "#22c55e",
        failure: "#ef4444",
      },
    },
  },
  plugins: [],
};
