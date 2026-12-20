import { test } from 'node:test';
import assert from 'node:assert/strict';
import { typeGuide, drawerLabels, plainLabel } from '../lib/aiTypeGuide.ts';
import { AI_REQUEST_TYPES, validateAiNew } from '../lib/aiTickets.ts';

test('every request type has its own guide with complete fields', () => {
  for (const t of AI_REQUEST_TYPES) {
    const g = typeGuide(t);
    for (const f of [g.description, g.current, g.proposed, g.outcome, g.value, g.details.version, g.details.standards, g.details.constraints]) assert.ok(f.label.length > 3, `${t} label`);
    for (const f of [g.description, g.current, g.proposed, g.outcome, g.value]) assert.ok(f.hint.length > 10, `${t} hint`);
    assert.ok(g.intro.length > 20 && g.title.length > 10 && g.workflowTitle && g.attach);
  }
});
test('the guides differ between the types', () => {
  const hints = AI_REQUEST_TYPES.map((t) => typeGuide(t).proposed.hint); assert.equal(new Set(hints).size, AI_REQUEST_TYPES.length);
  assert.match(typeGuide('Update BIM Standard').current.label, /current rule/i);
  assert.match(typeGuide('New Tool').proposed.label, /tool/i);
});
test('General Idea: optional labels, no "*" on the workflow fields; other types keep "*"', () => {
  const g = typeGuide('General Idea'); assert.equal(g.required, false);
  for (const f of [g.current, g.proposed, g.outcome, g.value]) assert.match(f.label, /\(optional\)$/);
  for (const t of ['New Tool', 'AI Solution', 'Update BIM Standard']) { const x = typeGuide(t); assert.equal(x.required, true); for (const f of [x.current, x.proposed, x.outcome, x.value]) assert.match(f.label, /\*$/); }
});
test('hidden "existing tools" field only where it is not relevant; AI Solution has a data/security hint', () => {
  assert.equal(typeGuide('Update BIM Standard').details.tools, null); assert.equal(typeGuide('General Idea').details.tools, null);
  assert.ok(typeGuide('New Tool').details.tools && typeGuide('AI Solution').details.tools);
  assert.match(typeGuide('AI Solution').details.constraints.label, /security/i);
});
test('unknown or empty type falls back to the New Tool guide; drawer labels have no markers', () => {
  assert.equal(typeGuide('').intro, typeGuide('New Tool').intro); assert.equal(typeGuide('Nonsense').title, typeGuide('New Tool').title);
  assert.equal(plainLabel('Expected output *'), 'Expected output'); assert.equal(plainLabel('Benefit (optional)'), 'Benefit');
  const d = drawerLabels('Update BIM Standard'); assert.equal(d.current, 'Current rule and the issue'); assert.equal(d.value, 'Reason and benefit');
});
test('validation messages follow the type', () => {
  const base = { title: 'Update door standard', software: 'Autodesk Revit', description: 'Add fire rating to the door standard sheet.', priority: 'Medium' };
  assert.equal(validateAiNew({ ...base, request_type: 'Update BIM Standard' } as any), 'Describe the current rule and the issue');
  assert.equal(validateAiNew({ ...base, request_type: 'New Tool', current_workflow: 'Manual renaming of sheets' } as any), 'Describe how the proposed tool should behave');
  assert.equal(validateAiNew({ ...base, request_type: 'General Idea' } as any), null);
});
