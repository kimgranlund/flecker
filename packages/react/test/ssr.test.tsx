import { defineScene } from '@flecker/core';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Stage, usePlayer } from '../src/index.js';

function Probe() {
  return <span>{usePlayer() === null ? 'no player' : 'player'}</span>;
}

describe('<Stage> on the server (FR-082)', () => {
  it('renders the container and poster only, with no player and no DOM access', () => {
    const html = renderToString(
      <Stage scene={defineScene({})} poster="/hero.png" className="hero">
        <Probe />
      </Stage>,
    );
    // React 19 also preloads the poster with a <link>.
    expect(html.replace(/^<link[^>]*>/, '')).toBe(
      '<div class="hero" style="position:relative"><img src="/hero.png" alt="" aria-hidden="true" style="position:absolute;inset:0;width:100%;height:100%;display:block"/><span>no player</span></div>',
    );
  });
});
