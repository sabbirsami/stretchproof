import { Header } from '../components/Header';

export default function HomePage() {
  return (
    <main>
      <Header />
      <section className="px-6">
        <h1 className="hero-title text-6xl w-[397px] tracking-tight">Fresh produce, delivered</h1>
        <p className="text-lg">We supply restaurants every morning.</p>
      </section>
    </main>
  );
}
