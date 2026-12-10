// A server component: the page shell renders on the server; the hero is a client component.
import Hero from './hero';

export default function Page() {
  return (
    <main>
      <Hero />
      <p style={{ padding: 16 }}>Server-rendered copy under the hero.</p>
    </main>
  );
}
