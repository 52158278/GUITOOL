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
        figma.ui.postMessage({
          type: 'selection',
          ok: true,
          node: { id: node.id, name: node.name, width: node.width, height: node.height, x: node.x, y: node.y }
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
