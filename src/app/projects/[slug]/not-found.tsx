import Link from "next/link";

export default function ProjectNotFound() {
  return (
    <main id="main" className="case-not-found">
      <h1>That page isn&apos;t here.</h1>
      <p>Pick a product from the home page.</p>
      <Link href="/#work">Back to work</Link>
    </main>
  );
}
