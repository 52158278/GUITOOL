// Game UI Forge — 识别阶段输出 schema（与 ANALYZE_PROMPT 对应）
// 坐标约定：box = [ymin, xmin, ymax, xmax]，归一化到 0-1000，便于模型稳定输出。
// 导入 Figma 时换算：px = value / 1000 * 图片实际尺寸，再叠加概念图在画布上的 origin 偏移。

// 结构审计（S1，只给建议）：附加在 analysis.components[i] 上
// audit: { composite, confidence, note, createdAt, source }
// layers: [{ name, role: base|overlay|content|decoration, box(相对部件裁图 0-1000),
//            z, confidence, reuseOf, reuseLayer, enabled }]
// layersApproved: boolean  // 用户确认后才允许 S2 真正拆分
const StructureAuditSchema = {
  components: [
    {
      id: 'string // C1, C2... 与请求顺序一致',
      name: 'string',
      composite: 'boolean // 是否多层叠加',
      confidence: 'number // 0-1',
      note: 'string // 简短理由，可空',
      layers: [
        {
          name: 'string',
          role: 'base | overlay | content | decoration',
          box: '[ymin, xmin, ymax, xmax] // 相对该部件裁图，0-1000',
          confidence: 'number',
          reuseOf: 'string | null // 复用的部件名',
          reuseLayer: 'string | null'
        }
      ]
    }
  ]
};

const AnalysisSchema = {
  components: [
    {
      name: 'string   // 短英文标识，如 "hp-bar"、"close-btn"',
      type: 'string   // button | panel | frame | icon | bar | text-plate | ...',
      box: '[ymin, xmin, ymax, xmax]  // 0-1000',
      nineSlice: '{ left, top, right, bottom } | null  // 可拉伸部件的九宫格边距(px)',
      occluded: 'boolean // 是否被其它元素部分遮挡（④重绘时需补全）',
      needsRedraw: 'boolean // 带字/被遮挡/背景不干净 → 需要重绘；false 可直接裁剪使用'
    }
  ],
  backgrounds: [
    {
      name: 'string',
      box: '[ymin, xmin, ymax, xmax]',
      embeddedIn: 'null | 组件名  // 背景层规则：UI框内嵌场景图时为独立背景，记录宿主组件'
    }
  ],
  occlusions: [
    { component: 'string // 部件名', onBackground: 'string // 压在哪个背景上' }
  ]
};

// 归一化坐标 → 图片像素坐标
function boxToPixels(box, imgWidth, imgHeight) {
  const [ymin, xmin, ymax, xmax] = box;
  return {
    x: Math.round(xmin / 1000 * imgWidth),
    y: Math.round(ymin / 1000 * imgHeight),
    width: Math.round((xmax - xmin) / 1000 * imgWidth),
    height: Math.round((ymax - ymin) / 1000 * imgHeight)
  };
}

// 基础校验：识别结果不可靠时宁可报错让人工介入，也不带病进入生图（可逆性原则）
function validateBox(box, label) {
  if (!Array.isArray(box) || box.length !== 4) return `${label} 的 box 必须是四元素数组`;
  if (box.some(v => typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1000)) {
    return `${label} 的 box 坐标必须是 0-1000 的数字`;
  }
  const [ymin, xmin, ymax, xmax] = box;
  if (xmax <= xmin || ymax <= ymin) return `${label} 的 box 面积必须大于 0`;
  return null;
}

function validateAnalysis(data) {
  if (!data || !Array.isArray(data.components)) return { ok: false, error: '缺少 components 数组' };
  if (!Array.isArray(data.backgrounds) || data.backgrounds.length === 0) {
    return { ok: false, error: '缺少 backgrounds（至少应有一层背景）' };
  }
  if (!Array.isArray(data.occlusions)) return { ok: false, error: '缺少 occlusions 数组' };
  for (const c of data.components) {
    if (!c || typeof c.name !== 'string' || !c.name.trim() || typeof c.type !== 'string' || !c.type.trim()) {
      return { ok: false, error: `组件 ${c && c.name ? c.name : '(未命名)'} 缺少名称或类型` };
    }
    const error = validateBox(c.box, `组件 ${c.name}`);
    if (error) return { ok: false, error };
    if (c.duplicateOf != null) {
      if (typeof c.duplicateOf !== 'string' || !c.duplicateOf.trim()) {
        return { ok: false, error: `组件 ${c.name} 的 duplicateOf 必须是非空名称或 null` };
      }
      if (c.duplicateOf.trim() === c.name) {
        return { ok: false, error: `组件 ${c.name} 不能复用自己` };
      }
    }
    if (c.skipGeneration != null && typeof c.skipGeneration !== 'boolean') {
      return { ok: false, error: `组件 ${c.name} 的 skipGeneration 必须是布尔值` };
    }
  }
  for (const b of data.backgrounds) {
    if (!b || typeof b.name !== 'string' || !b.name.trim()) {
      return { ok: false, error: '背景缺少名称' };
    }
    const error = validateBox(b.box, `背景 ${b.name}`);
    if (error) return { ok: false, error };
  }
  for (const o of data.occlusions) {
    if (!o || typeof o.component !== 'string' || typeof o.onBackground !== 'string') {
      return { ok: false, error: 'occlusions 必须包含 component 和 onBackground 名称' };
    }
  }
  return { ok: true };
}
