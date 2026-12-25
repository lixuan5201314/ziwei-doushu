import assert from 'node:assert/strict';
import { PALACE_NAMES_ORDER } from '../../lib/ziwei/constants';
import { chartReferencePrompt, pairReferencePrompt } from '../../lib/ziwei/reference-prompt';
import type { ReferenceTopic } from '../../lib/ziwei/reference-data';

const cases: Record<ReferenceTopic, string> = {
  overview: '请生成命格总览，按以下结构输出：\n命宫主星、事业与财运',
  personality: '请深度解析性格特质，按以下结构输出：\n命宫主星性格',
  love: '请深度分析感情婚姻运，按以下结构输出：\n事业与财运',
  career: '请深度分析事业运，按以下结构输出：\n财帛宫联动',
  wealth: '请深度分析财运，按以下结构输出：\n田宅宫与财库',
  health: '请分析健康运势，按以下结构输出：\n家庭与精神',
  family: '请重点分析【兄弟宫】（主管：兄弟关系、合伙人）',
  children: '子女宫说的是什么？',
  move: '请重点分析【迁移宫】（主管：外出机遇、人际格局）',
  friends: '请重点分析【仆役宫】',
  home: '请分析【大限天同化权】的飞化影响，按以下结构输出：\n天同化权落在【田宅】',
  spirit: '展开说说福德宫',
  parents: '父母怎么样？',
};
function readings(label: string) {
  return Object.fromEntries(Object.keys(cases).map(topic => [
    topic, `**【总览】**\n\n${label}-${topic}。\n\n**【一句话定调】**\n\n参考定调。\n\n**【命盘推演】**\n本宫主星：太阳。\n\n**【经典出处】**\n不应摘录的出处。`,
  ])) as Record<ReferenceTopic, string>;
}
const a = readings('sampleA');
const b = readings('sampleB');
const user = (content: string) => ({ role: 'user', content });
assert.equal(chartReferencePrompt(null, [user(cases.overview)]), '');
for (const [topic, question] of Object.entries(cases)) {
  const prompt = chartReferencePrompt(a, [user(question)]);
  assert.deepEqual(prompt.match(/sampleA-\w+/g), [`sampleA-${topic}`]);
  assert.match(prompt, /参考定调。/);
  assert.match(prompt, /本宫主星：太阳/);
  assert.doesNotMatch(prompt, /不应摘录的出处/);
}
const palaceTopics = ['overview', 'family', 'love', 'children', 'wealth', 'health', 'move', 'friends', 'career', 'home', 'spirit', 'parents'];
for (const [index, name] of PALACE_NAMES_ORDER.entries()) {
  const prompt = chartReferencePrompt(a, [user(`请重点分析【${name}】（主管：性格、感情）`)]);
  assert.deepEqual(prompt.match(/sampleA-\w+/g), [`sampleA-${palaceTopics[index]}`]);
}
const followup = chartReferencePrompt(a, [
  user(cases.overview), user(cases.wealth), { role: 'assistant', content: '事业' }, user('再详细说说'),
]);
assert.match(followup, /sampleA-wealth/);
assert.doesNotMatch(followup, /sampleA-overview|sampleA-career/);
const change = chartReferencePrompt(a, [user(cases.wealth), user('工作和感情呢？SECRET_QUESTION')]);
assert.deepEqual(change.match(/sampleA-\w+/g), ['sampleA-career', 'sampleA-love']);
assert.doesNotMatch(change, /SECRET_QUESTION/);

assert.deepEqual(pairReferencePrompt(null, null, ''), { status: 'none', prompt: '' });
assert.equal(pairReferencePrompt(a, null, '').status, 'a');
const right = pairReferencePrompt(null, b, '');
assert.equal(right.status, 'b');
assert.match(right.prompt, /乙方本命摘录[\s\S]*sampleB-love[\s\S]*sampleB-spirit/);
assert.doesNotMatch(right.prompt, /甲方本命摘录/);
const pair = pairReferencePrompt(a, b, '适合合伙创业吗？SECRET_QUESTION');
assert.equal(pair.status, 'both');
assert.match(pair.prompt, /甲方本命摘录[\s\S]*sampleA-career[\s\S]*乙方本命摘录[\s\S]*sampleB-career/);
assert.doesNotMatch(pair.prompt, /SECRET_QUESTION|不应摘录的出处/);
const huge = { ...a, wealth: '钱'.repeat(20_000), career: '事业'.repeat(10_000) };
assert.ok(chartReferencePrompt(huge, [user('财运和事业')]).length < 1600);
assert.ok(pairReferencePrompt(huge, huge, '财运和事业').prompt.length < 2500);
console.log('reference prompt regression passed');
