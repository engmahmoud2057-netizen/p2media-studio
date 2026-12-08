import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const publicDir = path.resolve(process.cwd(), 'public');
const html = fs.readFileSync(path.join(publicDir, 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(publicDir, 'styles.css'), 'utf8');
const js = fs.readFileSync(path.join(publicDir, 'app.js'), 'utf8');

test('Phase 2 Creative Glass UI: preserves RTL, 4-tab simple navigation, and zero heavy frameworks', () => {
  assert.ok(html.includes('<html lang="ar" dir="rtl">'));
  for (const tab of ['data-tab="home"', 'data-tab="channels"', 'data-tab="production"', 'data-tab="resources"']) {
    assert.ok(html.includes(tab), `Missing navigation tab ${tab}`);
  }
  assert.ok(!html.includes('react') && !html.includes('vue') && !html.includes('tailwind'));
  assert.ok(css.includes('backdrop-filter: blur('));
  assert.ok(css.includes(':focus-visible'));
  assert.ok(css.includes('prefers-reduced-motion'));
});

test('Phase 2 Creative Glass UI: connects to all live backend APIs and keeps future multi-channel disabled', () => {
  for (const endpoint of ['/api/channels', '/api/audience-intelligence', '/api/company-ops', '/api/memory', '/api/resources', '/api/meeting', '/api/episodes', '/api/telegram']) {
    assert.ok(js.includes(endpoint), `Frontend must wire live endpoint ${endpoint}`);
  }
  // Future New Channel button stays strictly disabled until Phase 3 backend
  assert.ok(html.includes('id="btnAddChannel"') && html.includes('disabled aria-disabled="true"'));
  assert.ok(js.includes('class="new-channel-card" type="button" disabled aria-disabled="true"'));
  // Never fabricate mock stats like 128.6M or 2.34M
  assert.ok(!html.includes('128.6M') && !html.includes('2.34M') && !js.includes('128.6M'));
});

test('Phase 2 Creative Glass UI: preserves progressive disclosure for employees, memories, analytics, incidents, and reports', () => {
  for (const id of ['agentsList', 'empMemoriesList', 'instMemoriesList', 'incidentsList', 'initiativesList', 'decisionsList', 'audSalmaFindings', 'charactersList', 'episodesList', 'chatLog']) {
    assert.ok(html.includes(`id="${id}"`), `Missing preserved panel #${id}`);
  }
  assert.ok(html.includes('<details class="glass-disclosure"'));
});
