/** Both analysis endpoints emit one JSON delta per SSE data line, then [DONE]. */
export async function readAnalysisStream(body: ReadableStream<Uint8Array>, onText: (text: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  const interrupted = '分析未完成，请重试。';

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      const lines = buffer.split('\n');
      buffer = done ? '' : lines.pop() ?? '';
      const previousLength = text.length;
      let completed = false;
      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const data = line.slice(5).trim();
        if (data === '[DONE]') {
          completed = true;
          break;
        }
        let event;
        try {
          event = JSON.parse(data);
        } catch {
          throw new Error(interrupted);
        }
        if (event?.error) throw new Error(typeof event.error === 'string' ? event.error : interrupted);
        const delta = event?.delta?.text;
        if (typeof delta !== 'string' || delta.trim() === '（分析未完成，请重试）') throw new Error(interrupted);
        text += delta;
      }
      if (text.length !== previousLength) onText(text);
      if (completed) {
        if (!text.trim()) throw new Error('AI 服务没有返回分析内容');
        return;
      }
      if (done) throw new Error(interrupted);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
