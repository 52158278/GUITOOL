// Game UI Forge — Figma 沙盒层
// 职责：读取选中节点、导出 PNG、把面板确认后的素材落地为画布节点。
// 注意：本层不能访问网络，所有 API 调用都在 ui.html 面板层完成。

figma.showUI(__html__, { width: 440, height: 680, themeColors: true });

// 把 base64 图片落成画布上的图片节点
function createImageNode(base64, name, x, y, width, height) {
  const bytes = figma.base64Decode(base64);
  const image = figma.createImage(bytes);
  const node = figma.createRectangle();
  node.name = name || 'UI 部件';
  node.resize(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));
  node.x = x;
  node.y = y;
  node.fills = [{ type: 'IMAGE', imageHash: image.hash, scaleMode: 'FILL' }];
  return node;
}

function currentSelection() {
  const node = figma.currentPage.selection[0];
  if (!node) return null;
  if (typeof node.exportAsync !== 'function') return null;
  return node;
}

// ============ 可编辑还原：把 ui.html 生成的原生结构计划落成 Figma 节点树 ============
// 计划里的坐标已是父节点相对坐标；AutoLayout 只对原生带 layoutMode 的帧启用。
const editableFontCache = {};

function solidPaints(list) {
  if (!Array.isArray(list)) return null;
  const paints = list.map(paint => {
    if (!paint || paint.type !== 'SOLID' || !paint.color) return null;
    return {
      type: 'SOLID',
      color: paint.color,
      opacity: paint.opacity === undefined ? 1 : paint.opacity
    };
  }).filter(Boolean);
  return paints.length ? paints : null;
}

async function loadEditableFont(family) {
  const key = family || 'Inter';
  if (editableFontCache[key]) return editableFontCache[key];
  const candidates = [key, 'Inter'];
  for (const name of candidates) {
    try {
      const font = { family: name, style: 'Regular' };
      await figma.loadFontAsync(font);
      editableFontCache[key] = font;
      return font;
    } catch (e) {
      // 换下一个候选字体
    }
  }
  throw new Error('没有可用字体');
}

function editableShellNode(item) {
  const type = String(item.type || '');
  if (type === 'ELLIPSE') return figma.createEllipse();
  if (type === 'FRAME' || type === 'GROUP' || type === 'COMPONENT' || type === 'COMPONENT_SET' ||
      type === 'INSTANCE' || type === 'SECTION') return figma.createFrame();
  return figma.createRectangle();
}

async function buildEditableNode(item, ctx, parent) {
  const w = Math.max(1, Math.round(item.w || 1));
  const h = Math.max(1, Math.round(item.h || 1));
  const component = item.componentKey ? ctx.components[item.componentKey] : null;
  let node = null;

  if (component) {
    node = component.createInstance();
    node.name = item.name || '组件实例';
    node.resize(w, h);
    if (item.hidden) node.visible = false;
    parent.appendChild(node);
    node.x = Math.round(item.x || 0);
    node.y = Math.round(item.y || 0);
    ctx.stats.instances++;
  } else {
    if (item.type === 'TEXT' && item.text) {
      try {
        const font = await loadEditableFont(item.font);
        node = figma.createText();
        node.fontName = font;
        node.textAutoResize = 'NONE';
        node.characters = String(item.text).slice(0, 200);
        if (item.fontSize) node.fontSize = item.fontSize;
        if (item.align) node.textAlignHorizontal = item.align;
      } catch (e) {
        ctx.warnings.push(`文字「${item.name}」字体不可用，已改为矩形占位`);
        node = null;
      }
    }
    if (!node) {
      const type = String(item.type || '');
      const willUseImage = item.assetName && ctx.images[item.assetName] && type !== 'TEXT';
      if (!willUseImage && (type === 'VECTOR' || type === 'STAR' || type === 'POLYGON' ||
          type === 'LINE' || type === 'BOOLEAN_OPERATION')) {
        if (!ctx.unsupported) ctx.unsupported = { count: 0, names: [] };
        ctx.unsupported.count++;
        if (ctx.unsupported.names.length < 5) ctx.unsupported.names.push(item.name);
      }
      node = editableShellNode(item);
    }
    node.name = item.name || '图层';
    node.resize(w, h);
    if (item.hidden) node.visible = false;
    if (item.radius !== null && item.radius !== undefined && 'cornerRadius' in node) {
      try { node.cornerRadius = item.radius; } catch (e) { /* 部分节点不支持统一圆角 */ }
    }
    if (item.assetName && ctx.images[item.assetName] && node.type !== 'TEXT') {
      node.fills = [{ type: 'IMAGE', imageHash: ctx.images[item.assetName], scaleMode: 'FILL' }];
      ctx.stats.images++;
    } else if (item.fills) {
      const paints = solidPaints(item.fills);
      if (paints) node.fills = paints;
    } else if (node.type !== 'TEXT') {
      // 原生填充是图片/渐变（或没有填充）时不做猜测，留空避免默认灰底挡住背景。
      node.fills = [];
    }
    // 交互图的全幅占位底色会盖住第 4 步补全背景：保留节点层级，只清空填充。
    if (item.clearFills && !item.assetName) node.fills = [];
    if (item.strokes) {
      const paints = solidPaints(item.strokes);
      if (paints) {
        node.strokes = paints;
        try { node.strokeWeight = 1; } catch (e) { /* 文字等节点可能不支持描边 */ }
      }
    }
    if (item.clipsContent === false && 'clipsContent' in node) {
      try { node.clipsContent = false; } catch (e) { /* 实例等类型不支持 */ }
    }
    if (node.type === 'TEXT') ctx.stats.texts++;
    parent.appendChild(node);
    node.x = Math.round(item.x || 0);
    node.y = Math.round(item.y || 0);
  }

  const children = Array.isArray(item.children) ? item.children : [];
  if (children.length) {
    if ('children' in node) {
      for (const child of children) await buildEditableNode(child, ctx, node);
    } else {
      ctx.warnings.push(`节点「${item.name}」是叶子类型却带子节点，已跳过其子节点`);
    }
  }

  // 原生有 layoutMode 的帧才生成 AutoLayout；没有就保持绝对定位。
  if (item.layout === 'HORIZONTAL' || item.layout === 'VERTICAL') {
    if (node.type === 'FRAME' || node.type === 'COMPONENT') {
      try {
        node.layoutMode = item.layout;
        node.primaryAxisSizingMode = 'FIXED';
        node.counterAxisSizingMode = 'FIXED';
        if (item.gap !== null && item.gap !== undefined) node.itemSpacing = item.gap;
        if (Array.isArray(item.padding) && item.padding.length === 4) {
          node.paddingTop = item.padding[0];
          node.paddingRight = item.padding[1];
          node.paddingBottom = item.padding[2];
          node.paddingLeft = item.padding[3];
        }
        node.resize(w, h);
        ctx.stats.autoLayouts++;
      } catch (e) {
        ctx.warnings.push(`节点「${item.name}」AutoLayout 应用失败：${String(e)}`);
      }
    }
  }

  ctx.stats.nodes++;
  return node;
}

// 读取 Figma 原生结构：类型/名称/相对坐标/尺寸/填充/描边/圆角/文字/自动布局/层级。
// 只用于给大模型提供布局语义，并随任务保存，供后续组件化与还原复用。
function paintSummary(paints) {
  if (!Array.isArray(paints)) return null;
  const list = paints.filter(p => p && p.visible !== false).slice(0, 3).map(p => {
    if (p.type === 'SOLID' && p.color) {
      const hex = '#' + [p.color.r, p.color.g, p.color.b]
        .map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
      return p.opacity !== undefined && p.opacity < 1 ? hex + '@' + Math.round(p.opacity * 100) + '%' : hex;
    }
    return p.type;
  });
  return list.length ? list : null;
}

function serializeNode(node, rootX, rootY, depth, budget) {
  if (!node || budget.count > 300) return null;
  budget.count++;
  const item = {
    id: node.id,
    type: node.type,
    name: node.name,
    x: Math.round((node.absoluteTransform[0][2] - rootX) * 10) / 10,
    y: Math.round((node.absoluteTransform[1][2] - rootY) * 10) / 10,
    w: Math.round(node.width * 10) / 10,
    h: Math.round(node.height * 10) / 10
  };
  if (node.visible === false) item.hidden = true;
  const fills = paintSummary(node.fills);
  if (fills) item.fills = fills;
  const strokes = paintSummary(node.strokes);
  if (strokes) item.strokes = strokes;
  if (typeof node.cornerRadius === 'number') item.radius = Math.round(node.cornerRadius);
  if (node.type === 'TEXT') {
    item.text = String(node.characters || '').slice(0, 120);
    if (typeof node.fontSize === 'number') item.fontSize = Math.round(node.fontSize);
    if (node.fontName && node.fontName !== figma.mixed) item.font = node.fontName.family;
    if (node.textAlignHorizontal) item.align = node.textAlignHorizontal;
  }
  if (node.layoutMode && node.layoutMode !== 'NONE') {
    item.layout = node.layoutMode;
    if (typeof node.itemSpacing === 'number') item.gap = Math.round(node.itemSpacing);
    item.padding = [node.paddingTop, node.paddingRight, node.paddingBottom, node.paddingLeft]
      .map(v => Math.round(v || 0)).join(',');
  }
  if (depth < 8 && 'children' in node && node.children.length) {
    const kids = node.children.slice(0, 80)
      .map(child => serializeNode(child, rootX, rootY, depth + 1, budget))
      .filter(Boolean);
    if (kids.length) item.children = kids;
    if (node.children.length > 80) item.childrenTruncated = node.children.length;
  }
  return item;
}

// 向上找最近的带项目标记的祖先（用户常常选中子图层而不是 Frame 本身）。
function findProjectOwner(node) {
  let current = node;
  let depth = 0;
  while (current && depth < 10) {
    try {
      const id = current.getPluginData && current.getPluginData('guf:projectId');
      if (id) {
        return { id, name: current.getPluginData('guf:projectName') || '' };
      }
    } catch (e) {
      // 忽略不支持 pluginData 的节点
    }
    current = current.parent;
    depth++;
  }
  return { id: '', name: '' };
}

// 项目标记：写在 Frame 的 pluginData 上，同一个文件内复制 Frame 会一起带过去。
function stampProject(node, msg) {
  if (!node || !msg || !msg.projectId) return;
  try {
    node.setPluginData('guf:projectId', String(msg.projectId));
    node.setPluginData('guf:projectName', String(msg.projectName || ''));
  } catch (e) {
    // 只读节点忽略
  }
}

// ============ 第 6 步：增量交互状态回填 ============
// 目标：clone 基线 Frame，只隐藏/替换增量区域内的旧节点，其余层级、AutoLayout、组件实例原样保留。
function incrementLocalPos(node, root) {
  return {
    x: node.absoluteTransform[0][2] - root.absoluteTransform[0][2],
    y: node.absoluteTransform[1][2] - root.absoluteTransform[1][2],
    width: node.width,
    height: node.height
  };
}

// 在 copy 树里按名称查找节点（递归，排除 root 自身）。
// 回填时用 clone 后节点的实时绝对坐标定位，避免扫描缓存坐标与 clone/detachAutoLayout 后布局失配。
function findNodeByName(root, name) {
  if (!root || !name) return null;
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (n !== root && n.name === name) return n;
    if ('children' in n && n.children) {
      for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]);
    }
  }
  return null;
}

function hideNodesInIncrementRegion(root, region) {
  const x0 = region.x, y0 = region.y;
  const x1 = region.x + region.w, y1 = region.y + region.h;
  let hidden = 0;
  const walk = (parent) => {
    for (const child of parent.children || []) {
      if (child.name === '背景') continue;
      const pos = incrementLocalPos(child, root);
      const ix0 = Math.max(x0, pos.x), iy0 = Math.max(y0, pos.y);
      const ix1 = Math.min(x1, pos.x + pos.width), iy1 = Math.min(y1, pos.y + pos.height);
      const inter = Math.max(0, ix1 - ix0) * Math.max(0, iy1 - iy0);
      const area = Math.max(1, pos.width * pos.height);
      if (inter / area >= 0.5) {
        child.visible = false;
        hidden++;
      } else if ('children' in child) {
        walk(child);
      }
    }
  };
  walk(root);
  return hidden;
}

const INCREMENT_NO_LABEL_KINDS = new Set([
  'bg', 'plate', 'frame', 'title', 'ornament', 'slot', 'badge', 'input', 'icon', 'track', 'barfill'
]);

async function createIncrementLabel(patch, item, region) {
  if (INCREMENT_NO_LABEL_KINDS.has(patch.kind)) return null;
  const isOption = patch.kind === 'radio' || patch.kind === 'tabs';
  const label = isOption ? item.name : patch.label;
  if (!label) return null;
  try {
    const font = await loadEditableFont(null);
    const text = figma.createText();
    text.fontName = font;
    text.textAutoResize = 'WIDTH_AND_HEIGHT';
    text.characters = String(label).slice(0, 40);
    let fontSize = Math.max(10, Math.min(28, Math.round(item.rect.h * 0.36)));
    text.fontSize = fontSize;
    const maxWidth = Math.max(24, item.rect.w * 0.9);
    while (fontSize > 10 && text.width > maxWidth) {
      fontSize -= 1;
      text.fontSize = fontSize;
    }
    text.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
    return text;
  } catch (e) {
    return null;
  }
}

async function applyIncrementPatches(msg) {
  const base = figma.getNodeById(msg.baseNodeId);
  if (!base) throw new Error('基线 Frame 不存在，请重新扫描');
  if (base.getPluginData && base.getPluginData('guf:incrementOf')) {
    throw new Error('基线是插件回填产物，请重新选中原始 Frame 扫描');
  }
  // 基线可写（Frame/Group）→ 就地回填进基线内部；
  // 基线是实例/形状等只读节点 → 克隆一份放到旁边回填，不让已生成结果白费。
  const baseWritable = ('children' in base) && base.type !== 'INSTANCE';
  const created = [];
  let nodes = 0;
  let hiddenNodes = 0;
  // 重复回填：删掉同一基线的旧结果。
  // 新结果嵌在基线内部 → 只递归搜基线子树；旧版本结果是基父/页面的顶层子节点 → 只查顶层。
  // 绝不能递归遍历整个页面：大文件里对几千个节点同步调 getPluginData 会卡死 Figma 主线程，
  // 表现就是鼠标长时间不可用。
  let removed = 0;
  const seen = new Set();
  const isStale = (node) => {
    try {
      const stamp = node.getPluginData ? node.getPluginData('guf:incrementOf') : '';
      if (stamp === base.id) return true;
      const projectStamp = node.getPluginData ? node.getPluginData('guf:projectId') : '';
      return !stamp && !!msg.projectId && projectStamp === msg.projectId
        && typeof node.name === 'string' && node.name.indexOf(' · 增量') >= 0;
    } catch (e) { return false; }
  };
  // 基线内部递归：新结果可能挂在基线里的任意父层
  const cleanupNested = (parentNode) => {
    for (const child of (parentNode.children || []).slice()) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      if (isStale(child)) { child.remove(); removed++; continue; }
      if ('children' in child) cleanupNested(child);
    }
  };
  // 顶层扫描：旧结果是基父/页面的直接子节点，不下钻
  const cleanupTopLevel = (parentNode) => {
    for (const child of (parentNode.children || []).slice()) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      if (isStale(child)) { child.remove(); removed++; }
    }
  };
  cleanupNested(base);
  if (base.parent) cleanupTopLevel(base.parent);
  if (base.parent !== figma.currentPage) cleanupTopLevel(figma.currentPage);
  // 回填前校验素材，避免空图（0×0 画布）导致 createImage 报 Image type is unsupported
  for (const patch of msg.patches || []) {
    for (const [stateName, asset] of Object.entries(patch.assets || {})) {
      if (!asset || !asset.base64 || asset.base64.length < 50) {
        throw new Error(`「${patch.label || patch.kind}」的「${stateName}」状态图是空图，请重新点一次生成`);
      }
    }
  }
  const hasAnyAsset = (msg.patches || []).some(patch => Object.keys(patch.assets || {}).length);
  if (!hasAnyAsset) throw new Error('没有可回填的状态图，请先生成');

  // 宿主节点：可写时就是基线本身（就地回填）；不可写时克隆一份放到基线右侧作为宿主。
  // 坐标始终以「原基线」为根计算（克隆体尺寸/内部布局一致，region 可直接复用）。
  let host = base;
  let placeNextTo = false;
  if (!baseWritable) {
    placeNextTo = true;
    let clone = null;
    try { clone = base.clone(); } catch (e) { clone = null; }
    if (clone && typeof clone.detachInstance === 'function') {
      try { clone.detachInstance(); } catch (e) { /* 忽略 */ }
    }
    const cloneWritable = clone && 'children' in clone && clone.type !== 'INSTANCE';
    if (!cloneWritable) {
      // 基线是形状等无法承载子层的节点：建一个同尺寸空 Frame 当宿主
      if (clone) { try { clone.remove(); } catch (e) { /* 忽略 */ } }
      clone = figma.createFrame();
      clone.resize(Math.max(1, Math.round(base.width)), Math.max(1, Math.round(base.height)));
      clone.fills = [];
      clone.clipsContent = false;
    }
    clone.name = (msg.baseName || base.name) + ' · 增量结果';
    const parent = base.parent || figma.currentPage;
    parent.appendChild(clone);
    if (typeof clone.detachAutoLayout === 'function') {
      try { clone.detachAutoLayout(); } catch (e) { /* 忽略 */ }
    }
    const box = base.absoluteBoundingBox || { x: base.x, y: base.y, width: base.width, height: base.height };
    clone.x = box.x + box.width + 80;
    clone.y = box.y;
    stampProject(clone, msg);
    clone.setPluginData('guf:incrementOf', base.id);
    host = clone;
  }

  // 就地回填：结果 Frame 直接放进宿主内部，对齐原控件位置；原控件整体隐藏（不删除）。
  const single = (msg.patches || []).length === 1;
  const localRect = (node) => {
    if (node === base) {
      return { x: 0, y: 0, w: Math.max(1, Math.round(base.width)), h: Math.max(1, Math.round(base.height)) };
    }
    const pos = incrementLocalPos(node, base);
    return {
      x: Math.round(pos.x), y: Math.round(pos.y),
      w: Math.max(1, Math.round(node.width)), h: Math.max(1, Math.round(node.height))
    };
  };
  const isResultNode = (node) => {
    try { return !!(node.getPluginData && node.getPluginData('guf:incrementOf')); } catch (e) { return false; }
  };

  for (const patch of msg.patches || []) {
    const assets = patch.assets || {};
    const stateNames = (patch.states || []).filter(name => assets[name]);
    if (!stateNames.length) continue;
    // 优先用扫描时记录的节点 id 精确定位；重名图层极多，按名字找极易匹配到别处，
    // 旧任务（没有 id）才退回按名字查找。
    const target = (patch.nodeId && figma.getNodeById(patch.nodeId))
      || findNodeByName(base, patch.nodeName);
    const scanItems = Array.isArray(patch.items) ? patch.items : [];
    let region = null;
    let items = [];
    let refNode = null;
    const hideTargets = [];
    const resolveItem = (item) => {
      const node = (item && item.nodeId && figma.getNodeById(item.nodeId))
        || (item && item.name ? findNodeByName(base, item.name) : null);
      const rect = node ? localRect(node) : (item && item.rect ? {
        x: Math.round(item.rect.x), y: Math.round(item.rect.y),
        w: Math.max(1, Math.round(item.rect.w)), h: Math.max(1, Math.round(item.rect.h))
      } : null);
      return { name: (item && item.name) || (node && node.name) || patch.label, node, rect };
    };
    const isOptionKind = patch.kind === 'radio' || patch.kind === 'tabs';
    if (isOptionKind && target) {
      // 单选/页签：找到成员共同的父组（AI 可能给的是选项节点，也可能直接给组节点）
      const memberIds = new Set(scanItems.map(entry => entry.nodeId).filter(Boolean));
      let group = null;
      if (scanItems.length > 1) {
        // 多成员：AI 给的通常是各选项，往上找共同父组
        const parentNode = target.parent;
        if (parentNode && 'children' in parentNode) {
          const hits = (parentNode.children || []).filter(k => memberIds.has(k.id)).length;
          if (hits >= 2) group = parentNode;
        }
        if (!group && 'children' in target
          && (target.children || []).some(k => memberIds.has(k.id))) group = target;
      } else {
        // 单成员：通常直接给的就是整个组（或基线本身）
        group = target;
      }
      if (group) {
        region = localRect(group);
        refNode = group;
        const liveKids = (group.children || [])
          .filter(k => !/^\s*@state\b/i.test(k.name) && !isResultNode(k));
        items = liveKids.map((kid, i) => ({
          name: (scanItems[i] && scanItems[i].name) || kid.name,
          rect: localRect(kid)
        }));
        // 基线本身就是该组时不能隐藏基线自己，改为隐藏组内子节点
        if (group === base) hideTargets.push(...liveKids);
        else hideTargets.push(group);
      }
    }
    if (!region) {
      const resolved = scanItems.length
        ? scanItems.map(resolveItem)
        : [{ name: patch.label, node: target, rect: target ? localRect(target) : null }];
      const valid = resolved.filter(entry => entry.rect);
      if (valid.length === 1) {
        region = valid[0].rect;
        refNode = valid[0].node || null;
        items = [{ name: valid[0].name || patch.label, rect: valid[0].rect }];
      } else if (valid.length > 1) {
        // 多成员（AI 识别的同款控件组）：并集包围盒，同一张图复用到每个位置
        const x0 = Math.min(...valid.map(entry => entry.rect.x));
        const y0 = Math.min(...valid.map(entry => entry.rect.y));
        const x1 = Math.max(...valid.map(entry => entry.rect.x + entry.rect.w));
        const y1 = Math.max(...valid.map(entry => entry.rect.y + entry.rect.h));
        region = { x: x0, y: y0, w: Math.max(1, Math.round(x1 - x0)), h: Math.max(1, Math.round(y1 - y0)) };
        items = valid.map(entry => ({ name: entry.name || patch.label, rect: entry.rect }));
      } else if (patch.region) {
        region = {
          x: Math.round(patch.region.x), y: Math.round(patch.region.y),
          w: Math.max(1, Math.round(patch.region.w)), h: Math.max(1, Math.round(patch.region.h))
        };
        items = [{ name: patch.label, rect: region }];
      }
      if (region) {
        for (const entry of resolved) {
          if (!entry.node) continue;
          if (entry.node === base) hideTargets.push(...(base.children || []).filter(k => !isResultNode(k)));
          else hideTargets.push(entry.node);
        }
      }
    }
    if (!region) continue;
    // 按位置去重：AI 可能把同一控件的多层嵌套节点（父子层都铺满、rect 相同）归为一组，
    // 不去重会在同一像素叠出多张一样的图。只保留位置真正不同的成员；网格多格因 x/y 不同会保留。
    const seenRect = new Set();
    items = items.filter(entry => {
      if (!entry || !entry.rect) return false;
      const key = `${Math.round(entry.rect.x)},${Math.round(entry.rect.y)},${Math.round(entry.rect.w)},${Math.round(entry.rect.h)}`;
      if (seenRect.has(key)) return false;
      seenRect.add(key);
      return true;
    });
    if (placeNextTo) {
      // 放旁边模式：原基线不动，在宿主副本里按区域隐藏原控件，避免重影
      hiddenNodes += hideNodesInIncrementRegion(host, region);
    } else {
      // 先隐藏原控件，再建结果层；否则区域兜底隐藏会把刚建好的容器也藏掉
      const hiddenSet = new Set();
      for (const node of hideTargets) {
        if (!node || node.id === base.id || hiddenSet.has(node.id)) continue;
        try { node.visible = false; hiddenSet.add(node.id); hiddenNodes++; } catch (e) { /* 忽略 */ }
      }
      if (!hideTargets.length) hiddenNodes += hideNodesInIncrementRegion(base, region);
    }
    const container = figma.createFrame();
    container.name = single ? '增量结果' : '增量结果 · ' + (patch.label || patch.kind);
    container.resize(Math.max(1, Math.round(region.w)), Math.max(1, Math.round(region.h)));
    container.fills = [];
    container.clipsContent = false;
    // 就地模式能定位到原控件时，直接挂到它的父层并用它的 x/y 对齐，避免 Group 坐标换算误差；
    // 放旁边模式统一挂到宿主副本，坐标用 region（与基线局部坐标一致）。
    let attached = false;
    if (!placeNextTo && refNode && refNode !== base && refNode.parent && 'children' in refNode.parent
      && refNode.parent.type !== 'INSTANCE') {
      try {
        refNode.parent.appendChild(container);
        container.x = Math.round(refNode.x);
        container.y = Math.round(refNode.y);
        attached = true;
      } catch (e) {
        attached = false;
      }
    }
    if (!attached) {
      host.appendChild(container);
      container.x = Math.round(region.x);
      container.y = Math.round(region.y);
    }
    stampProject(container, msg);
    container.setPluginData('guf:incrementOf', base.id);
    created.push({ id: container.id, name: container.name });
    const defaultState = assets[patch.defaultState] ? patch.defaultState : stateNames[0];
    const isOptionGroup = isOptionKind;
    if (isOptionGroup) {
      // 每个选项位置都叠放全部状态图：首个选项默认显示选中态（如 selected），其余显示默认态；
      // 设计师在图层面板切换可见性，即可把烧红态换到任意选项。
      const activeState = stateNames.find(name => name !== defaultState) || defaultState;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const visibleState = i === 0 ? activeState : defaultState;
        for (const stateName of stateNames) {
          const asset = assets[stateName];
          if (!asset) continue;
          const imageNode = createImageNode(asset.base64, stateName, 0, 0, item.rect.w, item.rect.h);
          container.appendChild(imageNode);
          imageNode.x = item.rect.x - region.x;
          imageNode.y = item.rect.y - region.y;
          imageNode.visible = stateName === visibleState;
          nodes++;
        }
        const label = await createIncrementLabel(patch, item, region);
        if (label) {
          container.appendChild(label);
          label.x = item.rect.x - region.x + (item.rect.w - label.width) / 2;
          label.y = item.rect.y - region.y + (item.rect.h - label.height) / 2;
          nodes++;
        }
      }
      continue;
    }
    // 非选项组：遍历所有 item，每个位置叠放全部状态图（首张可见=defaultState）。
    // 多成员时（AI 识别的同款格子组）同一张图复用到所有位置。
    const listItems = items.length ? items : [{ name: patch.label, rect: region }];
    for (let i = 0; i < listItems.length; i++) {
      const item = listItems[i];
      for (const stateName of stateNames) {
        const asset = assets[stateName];
        if (!asset) continue;
        const imageNode = createImageNode(asset.base64, stateName, 0, 0, item.rect.w, item.rect.h);
        container.appendChild(imageNode);
        imageNode.x = item.rect.x - region.x;
        imageNode.y = item.rect.y - region.y;
        imageNode.visible = stateName === defaultState;
        nodes++;
      }
      if (i === 0) {
        const label = await createIncrementLabel(patch, item, region);
        if (label) {
          container.appendChild(label);
          if (patch.kind === 'toggle') {
            label.x = item.rect.x - region.x + item.rect.w + 8;
            label.y = item.rect.y - region.y + (item.rect.h - label.height) / 2;
          } else {
            label.x = item.rect.x - region.x + (item.rect.w - label.width) / 2;
            label.y = item.rect.y - region.y + (item.rect.h - label.height) / 2;
          }
          nodes++;
        }
      }
    }
  }
  if (!created.length) throw new Error('没有可回填的状态图，请先生成');
  const createdNodes = created.map(entry => figma.getNodeById(entry.id)).filter(Boolean);
  figma.currentPage.selection = createdNodes;
  return {
    frames: created.length, nodes, hiddenNodes, removed,
    names: created.map(entry => entry.name),
    resultFrameId: created[0].id,
    resultFrameName: created.length === 1 ? created[0].name : created.map(entry => entry.name).join('、'),
    placedBeside: placeNextTo
  };
}

figma.ui.onmessage = async (msg) => {
  try {
    switch (msg.type) {
      // 读取当前选中的交互图信息
      case 'get-selection': {
        const node = currentSelection();
        if (!node) {
          figma.ui.postMessage({ type: 'selection', ok: false, error: '请先在画布中选中一个可导出的节点（如交互图 Frame）' });
          return;
        }
        const projectOwner = findProjectOwner(node);
        figma.ui.postMessage({
          type: 'selection',
          ok: true,
          node: {
            id: node.id, name: node.name, width: node.width, height: node.height, x: node.x, y: node.y,
            absX: node.absoluteTransform[0][2], absY: node.absoluteTransform[1][2],
            projectId: projectOwner.id,
            projectName: projectOwner.name,
            incrementOf: (node.getPluginData && node.getPluginData('guf:incrementOf')) || ''
          }
        });
        break;
      }

      // 导出选中节点为 PNG（base64），并带回它在画布上的绝对坐标，供后续还原位置
      case 'export-selection': {
        let node = null;
        if (msg.nodeId) {
          const target = figma.getNodeById(msg.nodeId);
          if (!target) {
            figma.ui.postMessage({ type: 'export', ok: false, error: '之前读取的交互图节点已不存在，请重新点「① 读取选中的交互图」' });
            return;
          }
          if (typeof target.exportAsync !== 'function') {
            figma.ui.postMessage({ type: 'export', ok: false, error: '之前读取的节点不支持导出，请重新读取' });
            return;
          }
          node = target;
        } else {
          if (figma.currentPage.selection.length > 1) {
            figma.ui.postMessage({ type: 'export', ok: false, error: '当前选中了多个节点，请只选中一个交互图再导出' });
            return;
          }
          node = currentSelection();
        }
        if (!node) {
          figma.ui.postMessage({ type: 'export', ok: false, error: '没有可导出的选中节点' });
          return;
        }
        const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 2 } });
        const rootX = node.absoluteTransform[0][2];
        const rootY = node.absoluteTransform[1][2];
        const budget = { count: 0 };
        figma.ui.postMessage({
          type: 'export',
          ok: true,
          base64: figma.base64Encode(bytes),
          origin: { x: rootX, y: rootY },
          width: node.width,
          height: node.height,
          name: node.name,
          nodeId: node.id,
          structure: serializeNode(node, rootX, rootY, 0, budget),
          structureNodes: budget.count
        });
        break;
      }

      // 把当前选中的 Figma 节点导出为参考图（不覆盖交互图状态）
      case 'export-reference': {
        const nodes = figma.currentPage.selection.filter(node => node && typeof node.exportAsync === 'function');
        if (!nodes.length) {
          figma.ui.postMessage({ type: 'reference-image', ok: false, error: '请先在画布中选中要作为参考图的节点（可多选）' });
          return;
        }
        const items = [];
        for (const node of nodes) {
          const bytes = await node.exportAsync({ format: 'PNG', constraint: { type: 'SCALE', value: 2 } });
          items.push({
            base64: figma.base64Encode(bytes),
            name: node.name,
            width: node.width,
            height: node.height
          });
        }
        figma.ui.postMessage({ type: 'reference-image', ok: true, items });
        break;
      }

      // 把一张图放到画布指定位置（概念图预览 / 背景铺底 / 部件还原都用它）
      case 'place-image': {
        const node = createImageNode(msg.base64, msg.name, msg.x || 0, msg.y || 0, msg.width, msg.height);
        figma.currentPage.appendChild(node);
        figma.viewport.scrollAndZoomIntoView([node]);
        figma.ui.postMessage({ type: 'placed', ok: true, id: node.id, name: node.name });
        break;
      }

      // 第 5 步：新建一个 Frame，背景铺底，部件按识别坐标摆放（每次都新建，不覆盖旧产物）
      case 'restore-ui': {
        const width = Math.max(1, Math.round(msg.width || 1));
        const height = Math.max(1, Math.round(msg.height || 1));
        const frame = figma.createFrame();
        frame.name = msg.name || 'UI 还原';
        frame.resize(width, height);
        frame.fills = [];
        frame.clipsContent = true;
        figma.currentPage.appendChild(frame);
        const originX = msg.origin ? msg.origin.x : figma.viewport.center.x - width / 2;
        const originY = msg.origin ? msg.origin.y : figma.viewport.center.y - height / 2;
        frame.x = Math.round(originX);
        frame.y = Math.round(originY);
        let placed = 0;
        if (msg.backgroundBase64) {
          const background = createImageNode(msg.backgroundBase64, '背景', 0, 0, width, height);
          frame.appendChild(background);
          placed++;
        }
        for (const item of msg.components || []) {
          const node = createImageNode(item.base64, item.name, 0, 0, item.width, item.height);
          node.x = Math.round(item.x);
          node.y = Math.round(item.y);
          if (item.nineSlice) node.setPluginData('nineSlice', JSON.stringify(item.nineSlice));
          frame.appendChild(node);
          placed++;
        }
        stampProject(frame, msg);
        figma.viewport.scrollAndZoomIntoView([frame]);
        figma.ui.postMessage({ type: 'restored', ok: true, id: frame.id, name: frame.name, placed });
        break;
      }

      // 第 5 步（新）：可编辑层级还原。另建独立 Frame，保留旧「UI 还原」结果。
      // 数据来源：ui.html 用 selectionSpec + analysis + assets 生成的 root 节点树。
      case 'restore-ui-editable': {
        if (!msg.root) throw new Error('缺少可编辑还原计划（第 1 步未保存原生结构）');
        const width = Math.max(1, Math.round(msg.width || 1));
        const height = Math.max(1, Math.round(msg.height || 1));
        const frame = figma.createFrame();
        frame.name = msg.name || 'UI 还原·可编辑';
        frame.resize(width, height);
        frame.fills = [];
        frame.clipsContent = true;
        figma.currentPage.appendChild(frame);
        const originX = msg.origin ? msg.origin.x : figma.viewport.center.x - width / 2;
        const originY = msg.origin ? msg.origin.y : figma.viewport.center.y - height / 2;
        frame.x = Math.round(originX);
        frame.y = Math.round(originY);

        const ctx = {
          components: {},
          images: {},
          warnings: [],
          stats: { nodes: 0, images: 0, autoLayouts: 0, components: 0, instances: 0, texts: 0, fallbacks: 0 }
        };
        if (msg.backgroundBase64) {
          const background = createImageNode(msg.backgroundBase64, '背景', 0, 0, width, height);
          background.locked = true;
          frame.appendChild(background);
          ctx.stats.nodes++;
        }
        for (const asset of (msg.assets || [])) {
          if (!asset || !asset.name || !asset.base64) continue;
          ctx.images[asset.name] = figma.createImage(figma.base64Decode(asset.base64)).hash;
        }

        // 组件库放在还原 Frame 右侧：重复部件的单状态组件定义在这里，画布里用实例复用。
        const defs = Array.isArray(msg.componentDefs) ? msg.componentDefs : [];
        if (defs.length) {
          const library = figma.createFrame();
          library.name = '组件库·可编辑';
          library.fills = [{ type: 'SOLID', color: { r: 0.95, g: 0.95, b: 0.95 } }];
          library.layoutMode = 'VERTICAL';
          library.primaryAxisSizingMode = 'AUTO';
          library.counterAxisSizingMode = 'AUTO';
          library.itemSpacing = 16;
          library.paddingTop = 16;
          library.paddingRight = 16;
          library.paddingBottom = 16;
          library.paddingLeft = 16;
          library.x = frame.x + width + 120;
          library.y = frame.y;
          figma.currentPage.appendChild(library);
          for (const def of defs) {
            const component = figma.createComponent();
            component.name = '部件/' + (def.name || def.key);
            component.resize(
              Math.max(1, Math.round(def.w || 1)),
              Math.max(1, Math.round(def.h || 1))
            );
            if (def.assetName && ctx.images[def.assetName]) {
              component.fills = [{ type: 'IMAGE', imageHash: ctx.images[def.assetName], scaleMode: 'FILL' }];
            } else {
              component.fills = [];
            }
            library.appendChild(component);
            ctx.components[def.key] = component;
            ctx.stats.components++;
          }
        }

        const rootChildren = Array.isArray(msg.root.children) ? msg.root.children : [];
        for (const child of rootChildren) await buildEditableNode(child, ctx, frame);
        if (ctx.unsupported && ctx.unsupported.count) {
          ctx.warnings.push(`${ctx.unsupported.count} 个未匹配的矢量/星形节点无法原样重建，已用矩形占位（` +
            ctx.unsupported.names.join('、') + (ctx.unsupported.count > 5 ? '…' : '') + '）');
        }
        if (msg.root.layout) {
          ctx.warnings.push('根节点原生带 AutoLayout，已按固定坐标还原以保留背景铺底');
        }

        // 未匹配部件：按识别框坐标贴图，单独放进一个透明容器，避免可编辑稿出现大片空占位。
        const fallbacks = Array.isArray(msg.fallbacks) ? msg.fallbacks : [];
        if (fallbacks.length) {
          const layer = figma.createFrame();
          layer.name = '未匹配部件（按识别框贴图）';
          layer.resize(width, height);
          layer.fills = [];
          layer.clipsContent = false;
          layer.x = 0;
          layer.y = 0;
          frame.appendChild(layer);
          for (const item of fallbacks) {
            if (!item || !item.assetName || !ctx.images[item.assetName]) continue;
            const node = figma.createRectangle();
            node.name = item.name || '未匹配部件';
            node.resize(Math.max(1, Math.round(item.w || 1)), Math.max(1, Math.round(item.h || 1)));
            node.fills = [{ type: 'IMAGE', imageHash: ctx.images[item.assetName], scaleMode: 'FILL' }];
            layer.appendChild(node);
            node.x = Math.round(item.x || 0);
            node.y = Math.round(item.y || 0);
            ctx.stats.fallbacks++;
          }
        }

        stampProject(frame, msg);
        figma.viewport.scrollAndZoomIntoView([frame]);
        figma.ui.postMessage({
          type: 'restored-editable',
          ok: true,
          id: frame.id,
          name: frame.name,
          nodes: ctx.stats.nodes,
          images: ctx.stats.images,
          autoLayouts: ctx.stats.autoLayouts,
          components: ctx.stats.components,
          instances: ctx.stats.instances,
          texts: ctx.stats.texts,
          fallbacks: ctx.stats.fallbacks,
          warnings: ctx.warnings
        });
        break;
      }

      // 任务文件丢失后的恢复：从第 5 步生成的「UI 还原」Frame 里取回每个图片图层的原始 PNG
      case 'recover-frame': {
        const node = figma.currentPage.selection[0];
        if (!node || !('children' in node)) {
          throw new Error('请先选中第 5 步生成的「UI 还原」Frame');
        }
        const items = [];
        let backgroundBase64 = null;
        const frameX = node.absoluteTransform[0][2];
        const frameY = node.absoluteTransform[1][2];
        const walk = async (parent) => {
          for (const child of parent.children || []) {
            if ('children' in child) {
              await walk(child);
              continue;
            }
            const fills = Array.isArray(child.fills) ? child.fills : [];
            const imageFill = fills.find(fill => fill.type === 'IMAGE' && fill.imageHash);
            if (!imageFill) continue;
            const image = figma.getImageByHash(imageFill.imageHash);
            if (!image) continue;
            const bytes = await image.getBytesAsync();
            const base64 = figma.base64Encode(bytes);
            if (child.name === '背景') {
              backgroundBase64 = base64;
            } else {
              items.push({
                name: child.name,
                x: child.absoluteTransform[0][2] - frameX,
                y: child.absoluteTransform[1][2] - frameY,
                width: child.width,
                height: child.height,
                base64
              });
            }
          }
        };
        await walk(node);
        figma.ui.postMessage({
          type: 'recovered',
          ok: true,
          frame: {
            id: node.id,
            name: node.name,
            width: node.width,
            height: node.height,
            x: node.absoluteTransform[0][2],
            y: node.absoluteTransform[1][2]
          },
          backgroundBase64,
          items
        });
        break;
      }

      // 用最新素材替换画布上已有「UI 还原」Frame 里的同名图片节点（不新建 Frame，不改位置/尺寸）
      case 'replace-ui': {
        let frame = null;
        if (msg.frameId) {
          const node = figma.getNodeById(msg.frameId);
          if (node && 'children' in node) frame = node;
        }
        if (!frame) {
          const sel = figma.currentPage.selection[0];
          if (sel && 'children' in sel) frame = sel;
        }
        if (!frame || !('children' in frame)) {
          throw new Error('请先在画布选中一个「UI 还原」Frame（或先还原一次生成目标 Frame）');
        }
        const byName = new Map();
        for (const comp of (msg.components || [])) {
          if (comp && comp.name && comp.base64) byName.set(comp.name, comp.base64);
        }
        let replaced = 0;
        const walk = (parent) => {
          for (const child of parent.children || []) {
            if ('children' in child) { walk(child); continue; }
            if (child.name === '背景' && msg.backgroundBase64) {
              const img = figma.createImage(figma.base64Decode(msg.backgroundBase64));
              child.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FILL' }];
              replaced++;
              continue;
            }
            const base64 = byName.get(child.name);
            if (!base64) continue;
            const img = figma.createImage(figma.base64Decode(base64));
            // 保持节点的位置与尺寸不变，只替换图片内容（scaleMode FILL 会自动适配）
            child.fills = [{ type: 'IMAGE', imageHash: img.hash, scaleMode: 'FILL' }];
            replaced++;
          }
        };
        walk(frame);
        figma.ui.postMessage({ type: 'replaced', ok: true, id: frame.id, name: frame.name, replaced });
        break;
      }

      // 第 6 步：增量补丁回填到基线副本（每个状态一个 Frame）
      case 'apply-increment': {
        const result = await applyIncrementPatches(msg);
        figma.ui.postMessage({ type: 'increment-applied', ok: true, ...result });
        break;
      }

      case 'notify': {
        figma.notify(msg.text || '');
        break;
      }

      // 面板持久化存储（面板是 data: URL，localStorage 被禁用，必须走沙盒的 clientStorage）
      case 'storage-get': {
        const value = await figma.clientStorage.getAsync(msg.key);
        figma.ui.postMessage({ type: 'storage-value', key: msg.key, value: value === undefined ? null : value });
        break;
      }
      case 'storage-set': {
        await figma.clientStorage.setAsync(msg.key, msg.value);
        figma.ui.postMessage({ type: 'storage-set', ok: true });
        break;
      }
    }
  } catch (e) {
    figma.ui.postMessage({ type: 'error', source: msg.type, error: String(e) });
  }
};
