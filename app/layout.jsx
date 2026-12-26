export const metadata = {
  title: "Saar — Finish the books you buy",
  description: "A gentle, books-only reading companion for adults in India.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#fafafa", color: "#111" }}>{children}</body>
    </html>
  );
}
