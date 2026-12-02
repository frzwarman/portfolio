import { About } from "@/components/home/About";
import { Contact } from "@/components/home/Contact";
import { Hero } from "@/components/home/Hero";
import { Work } from "@/components/home/Work";
import styles from "./page.module.css";

export default function Home() {
  return (
    <main id="main">
      <Hero />
      <Work />
      <div className={styles.rest}>
        <About />
        <Contact />
      </div>
    </main>
  );
}
