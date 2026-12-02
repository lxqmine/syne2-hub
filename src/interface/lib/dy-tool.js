// social_dy 工具定义。单独放一个文件，免得往 index.js 里塞大段字符串。
import { makeDy } from './dy.mjs';

export function makeDyTool({ root, config, wrap, textOut }) {
  return {
    name: 'social_dy',
    description:
      '抖音深度接口：detail（视频详情）/ comments（评论）/ search（搜索）。前两个走真浏览器、让抖音页面自己签 a_bogus；搜索页会掉验证码中间页，掉了就如实报。',
    parameters: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['detail', 'comments', 'search'], description: '要做什么' },
        aweme_id: { type: 'string', description: '视频 id（detail / comments 用）' },
        q: { type: 'string', description: '关键词（search 用）' },
        rounds: { type: 'number', description: '评论滚动次数，默认 3' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    output: textOut,
    async execute(args) {
      return wrap(async () => {
        const dy = makeDy({ root, port: Number(config.port || 9227) });
        if (args.action === 'detail') {
          const d = await dy.detail(args.aweme_id);
          return [
            d.desc,
            `作者 ${d.author}｜时长 ${d.duration_s}s｜赞 ${d.digg}｜评 ${d.comment}｜转 ${d.share}｜藏 ${d.collect}`,
            `音乐 ${d.music || '-'}｜话题 ${(d.hashtags || []).join(' ') || '-'}`,
          ].join('\n');
        }
        if (args.action === 'comments') {
          const rows = await dy.comments(args.aweme_id, args.rounds || 3);
          if (!rows.length) return '没收到评论（页面没有触发 comment/list）';
          return rows
            .map((c) => `赞${c.digg} ${c.ip || ''} ${c.user}：${String(c.text || '').replace(/\n/g, ' ').slice(0, 80)}`)
            .join('\n');
        }
        const rows = await dy.search(args.q || '');
        if (!rows.length) return '没结果';
        return rows.map((r) => `${r.digg ?? '-'} ${r.id} ${r.desc}`).join('\n');
      });
    },
  };
}
