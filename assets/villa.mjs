import {
  LOCAL, ROOT, $, album, categoryText, description, draft, el, getJSON, imageURL,
  localRequest, locationText, majorText, role, setTaxonomy, sortProjects, taxonomy, title,
} from './core.js?v=area-20261216';

const params = new URLSearchParams(location.search);
const detail = $('#project-detail');
const viewer = $('#image-viewer');
const preview = $('#preview');
const previewModes = [
  ['folderPreview', '本地图片预览', 'Local image preview', '?folders=1'],
  ['preview', '本地项目草稿预览', 'Local project draft preview', ''],
  ['orderPreview', '本地排序与精选预览', 'Local order and featured preview', '?sort=1'],
  ['homepagePreview', '本地首页与团队预览', 'Local homepage and team preview', '?homepage=1'],
];
const mode = LOCAL ? previewModes.find(([key]) => params.has(key)) : undefined;
const fallbackName = { zh: '私宅别墅设计', en: 'Private Residences' };
const fallbackImage = new URL('assets/villa-cover.webp', ROOT).href;
const albums = new Map();
let language = params.get('lang') || localStorage.getItem('lgx-villa-language') || 'zh';
let activeArea = params.get('area') || 'all';
let projects;
let homepage;
let projectDraft;
let opened;
let pictures = [];
let imageIndex = 0;
let galleryTicket = 0;
let projectTrigger;
let shareTimer;

const t = (zh, en) => language === 'en' ? en : zh;
const localized = (value) => value?.[language] || value?.zh || '';
const projectTitle = (p) => title(p, language) || title(p, 'zh') || t('未命名项目', 'Untitled project');
const admin = new URL('admin/' + (mode?.[3] ?? ''), ROOT);

function renderHomepage() {
  const name = localized(homepage?.name ?? fallbackName);
  document.title = 'LGX ' + name;
  document.querySelectorAll('[data-site-name]').forEach((node) => { node.textContent = name; });
  if (!homepage) return;
  $('#team-title').textContent = localized(homepage.heading);
  $('#team-members').replaceChildren(...homepage.members.map((member) => {
    const card = el('article');
    card.append(el('h3', localized(member.name)), el('p', localized(member.role), 'team-role'));
    for (const paragraph of localized(member.bio).split('\n').filter((line) => line.trim())) {
      card.append(el('p', paragraph));
    }
    if (member.url && URL.canParse(member.url)) {
      const url = new URL(member.url);
      if (url.protocol === 'https:' && !url.username && !url.password) {
        const link = el('a', localized(member.link) || t('联系', 'Contact'), 'text-link');
        link.href = url.href;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        card.append(link);
      }
    }
    return card;
  }));
}

function renderHero() {
  const visible = projects?.filter((p) => p.id !== projectDraft?.id || p.published !== false) ?? [];
  const chosen = visible.find((p) => p.featured && p.image) || visible.find((p) => p.image);
  const image = $('#hero-image');
  const link = $('#hero-project');
  image.src = chosen ? imageURL(chosen.image) : fallbackImage;
  image.alt = chosen ? projectTitle(chosen) : '';
  link.hidden = !chosen;
  if (chosen) {
    link.querySelector('.image-note').textContent = projectTitle(chosen);
    link.href = '#project/' + chosen.id;
  }
}

function renderWork() {
  const filters = [
    { id: 'all', name: '全部作品', englishName: 'All projects' },
    ...taxonomy.groups.flatMap(({ id }) => taxonomy.categories.filter((item) => item.parentId === id)),
  ];
  if (!filters.some(({ id }) => id === activeArea)) activeArea = 'all';
  const filterList = $('#area-list');
  filterList.replaceChildren(...filters.map((choice) => {
    const count = projects?.filter((project) => choice.id === 'all' || project.categoryId === choice.id).length;
    const control = el('button', undefined, 'area-button');
    control.type = 'button';
    control.dataset.id = choice.id;
    control.setAttribute('aria-pressed', activeArea === choice.id);
    control.append(el('span', t(choice.name, choice.englishName || choice.name)),
      el('span', count === undefined ? '' : String(count), 'count'));
    control.onclick = () => {
      const scrollLeft = filterList.scrollLeft;
      const pinned = filterList.getBoundingClientRect().top <= 1;
      activeArea = choice.id;
      const url = new URL(location.href);
      url.searchParams.delete('budget');
      if (activeArea === 'all') url.searchParams.delete('area');
      else url.searchParams.set('area', activeArea);
      history.replaceState(null, '', url);
      renderWork();
      if (pinned) $('#area-start').scrollIntoView({ behavior: 'instant' });
      filterList.scrollLeft = scrollLeft;
      filterList.querySelector(`[data-id="${choice.id}"]`).focus({ preventScroll: true });
    };
    return control;
  }));
  const status = $('#results-status');
  if (!projects) {
    status.textContent = projects === null
      ? t('项目资料暂时无法读取，请刷新页面。', 'Projects could not be loaded. Refresh to try again.')
      : t('正在读取项目…', 'Loading projects…');
    return;
  }
  const matches = projects.filter((p) => activeArea === 'all' || p.categoryId === activeArea);
  status.textContent = matches.length
    ? t(`${matches.length} 个项目`, `${matches.length} ${matches.length === 1 ? 'project' : 'projects'}`)
    : t('该分类暂无作品', 'No projects in this category yet');
  $('#project-list').replaceChildren(...matches.map((project) => {
    const card = el('a', undefined, 'project-card');
    card.href = '#project/' + project.id;
    const cover = el('div', undefined, 'project-cover');
    if (project.image) {
      const image = el('img');
      image.src = imageURL(project.image);
      image.alt = '';
      image.loading = 'lazy';
      cover.append(image);
    } else {
      cover.classList.add('no-cover');
      cover.textContent = t('暂无项目图片', 'No project images yet');
    }
    if (project.imageCount > 1) {
      cover.append(el('span', t(project.imageCount + ' 张影像', project.imageCount + ' images'), 'picture-count'));
    }
    card.append(cover);
    const areaLabel = categoryText(project, language);
    if (areaLabel) card.append(el('span', areaLabel, 'project-card-area'));
    card.append(el('strong', projectTitle(project)));
    const place = locationText(project, language);
    if (place) card.append(el('span', place, 'muted'));
    return card;
  }));
}

function renderPictures() {
  $('#project-gallery').replaceChildren(...pictures.map((picture, index) => {
    const figure = el('figure');
    const button = el('button');
    button.type = 'button';
    button.setAttribute('aria-label', t(`查看第 ${index + 1} 张图片`, `View image ${index + 1}`));
    const image = el('img');
    image.src = imageURL(picture.src);
    image.alt = localized(picture.caption) || projectTitle(opened);
    image.loading = index < 2 ? 'eager' : 'lazy';
    if (picture.width && picture.height) {
      image.width = picture.width;
      image.height = picture.height;
    }
    button.append(image);
    button.onclick = () => { showImage(index); viewer.showModal(); };
    figure.append(button);
    const number = String(index + 1).padStart(2, '0');
    const caption = localized(picture.caption) || projectTitle(opened);
    figure.append(el('figcaption', number + ' / ' + caption));
    return figure;
  }));
}

async function openProject(project) {
  const ticket = ++galleryTicket;
  opened = project;
  pictures = [];
  const category = [majorText(project, language), categoryText(project, language)].filter(Boolean).join(' / ');
  $('#project-area').textContent = [category, project.sample && t('概念方案', 'Concept design')].filter(Boolean).join(' · ');
  $('#project-title').textContent = projectTitle(project);
  $('#project-subtitle').textContent = title(project, t('en', 'zh')) || '';
  const cover = $('#detail-cover');
  const coverImage = el('img');
  coverImage.alt = projectTitle(project);
  coverImage.src = imageURL(project.image);
  coverImage.fetchPriority = 'high';
  cover.hidden = !project.image;
  cover.disabled = true;
  cover.replaceChildren(coverImage);

  const fields = [
    [t('地点', 'Location'), locationText(project, language)],
    [t('类型', 'Typology'), category],
    [t('参与角色', 'Role'), role(project, language)],
    [t('项目日期', 'Dates'), project.year],
  ];
  $('#project-meta').replaceChildren(...fields.map(([label, value]) => {
    const pair = el('div');
    pair.append(el('dt', label), el('dd', value || t('未注明', 'Not specified')));
    return pair;
  }));
  const overview = description(project, language) || '';
  $('#project-description').textContent = overview;
  $('#date-note').hidden = !project.year;
  $('#source-text').textContent = project.originalDescription || '';
  $('#project-source').hidden = !project.originalDescription || project.originalDescription === overview;
  $('#project-source').open = false;
  $('#project-overview').hidden = !overview && !project.originalDescription;
  const nextLink = $('#next-project');
  const matching = projects.filter(p => activeArea === 'all' || p.categoryId === activeArea);
  const group = matching.includes(project) ? matching : projects;
  nextLink.hidden = Boolean(projectDraft) || group.length < 2;
  if (!nextLink.hidden) {
    const next = group[(group.indexOf(project) + 1) % group.length];
    nextLink.href = '#project/' + next.id;
    const nextTitle = el('span');
    nextTitle.append(el('small', t('下一个项目', 'NEXT PROJECT')), el('span', projectTitle(next)));
    nextLink.replaceChildren(nextTitle, el('span', '↗'));
  }
  $('#back-project').textContent = projectDraft
    ? (mode[0] === 'folderPreview' ? t('← 返回图片文件夹', '← Back to folders') : t('← 返回编辑', '← Back to editor'))
    : t('← 返回作品', '← Back to work');
  $('#share-project').hidden = Boolean(mode);
  $('#share-project').textContent = t('复制链接 ↗', 'Copy link ↗');
  $('#album-count').textContent = '';
  $('#retry-album').hidden = true;
  renderPictures();
  if (!detail.open) detail.showModal();
  detail.scrollTop = 0;
  const status = $('#gallery-status');
  status.textContent = t('正在读取相册…', 'Loading gallery…');
  try {
    const data = projectDraft?.id === project.id ? projectDraft.album
      : albums.get(project.id) || await album(project);
    if (ticket !== galleryTicket || !detail.open) return;
    albums.set(project.id, data);
    pictures = data.images;
    cover.disabled = !pictures.length;
    $('#album-count').textContent = pictures.length + t(' 张', pictures.length === 1 ? ' image' : ' images');
    status.textContent = pictures.length ? '' : t('暂无项目图片', 'No project images yet');
    renderPictures();
  } catch {
    if (ticket !== galleryTicket) return;
    status.textContent = t('相册加载失败，请检查网络后重试。', 'The gallery could not be loaded.');
    $('#retry-album').hidden = false;
  }
}

function showImage(index) {
  const total = pictures.length;
  if (!total) return;
  setZoom(false);
  imageIndex = (index + total) % total;
  const picture = pictures[imageIndex];
  $('#viewer-image').src = imageURL(picture.src);
  $('#viewer-image').alt = localized(picture.caption) || projectTitle(opened);
  $('#viewer-count').textContent = `${imageIndex + 1} / ${total}`;
  $('#viewer-caption').textContent = projectTitle(opened);
  $('#prev-image').disabled = $('#next-image').disabled = total < 2;
}

function setZoom(zoomed) {
  const stage = $('#viewer-stage');
  stage.classList.toggle('zoomed', zoomed);
  $('#zoom-image').setAttribute('aria-pressed', String(zoomed));
  $('#zoom-image').textContent = zoomed ? t('适应屏幕', 'Fit to screen') : t('放大细节', 'Zoom in');
  stage.scrollLeft = zoomed ? (stage.scrollWidth - stage.clientWidth) / 2 : 0;
  stage.scrollTop = zoomed ? (stage.scrollHeight - stage.clientHeight) / 2 : 0;
}

function showRoute() {
  const id = window.location.hash.startsWith('#project/') ? window.location.hash.slice(9) : '';
  const project = projects?.find(p => p.id === id);
  if (project && detail.open && opened?.id === id) return;
  if (viewer.open) viewer.close();
  if (project) {
    void openProject(project);
    return;
  }
  galleryTicket++;
  opened = null;
  if (detail.open) detail.close();
  projectTrigger?.focus({preventScroll: true});
  projectTrigger = null;
  if (id && projects) $('#results-status').textContent = t('未找到此项目', 'Project not found');
}

function closeProject() {
  if (projectDraft) {
    window.location.replace(admin);
  } else if (history.state?.villaProject) {
    history.back();
  } else {
    history.replaceState(null, '', '#work');
    showRoute();
    $('#work').scrollIntoView({behavior: 'instant'});
  }
}

document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="#project/"]');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (detail.open) {
    history.replaceState(history.state, '', link.href);
  } else {
    projectTrigger = link;
    history.pushState({villaProject: true}, '', link.href);
  }
  showRoute();
});
$('#back-project').onclick = closeProject;
detail.addEventListener('cancel', event => {
  event.preventDefault();
  closeProject();
});
$('#detail-cover').onclick = () => {
  if (!pictures.length) return;
  showImage(0);
  viewer.showModal();
};
$('#close-viewer').onclick = () => viewer.close();
$('#retry-album').onclick = () => { if (opened) void openProject(opened); };
$('#share-project').onclick = async () => {
  const link = new URL(window.location.href);
  link.searchParams.set('lang', language);
  try {
    await navigator.clipboard.writeText(link.href);
    $('#share-project').textContent = t('已复制', 'Copied');
    clearTimeout(shareTimer);
    shareTimer = setTimeout(() => { $('#share-project').textContent = t('复制链接 ↗', 'Copy link ↗'); }, 1800);
  } catch {
    window.prompt(t('复制项目链接', 'Copy project link'), link.href);
  }
};
$('#zoom-image').onclick = $('#viewer-image').onclick = () => setZoom(!$('#viewer-stage').classList.contains('zoomed'));
let touchStart;
const stage = $('#viewer-stage');
stage.addEventListener('touchstart', event => {
  touchStart = event.touches.length === 1 ? event.touches[0] : null;
}, {passive: true});
stage.addEventListener('touchend', event => {
  if (!touchStart || stage.classList.contains('zoomed')) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - touchStart.clientX;
  const dy = touch.clientY - touchStart.clientY;
  touchStart = null;
  if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.5) showImage(imageIndex + (dx < 0 ? 1 : -1));
}, {passive: true});

function translate() {
  document.documentElement.lang = t('zh-CN', 'en');
  document.querySelectorAll('[data-zh]').forEach((node) => { node.textContent = localized(node.dataset); });
  document.querySelectorAll('[data-lang]').forEach((node) => node.setAttribute('aria-pressed', node.dataset.lang === language));
  if (mode) $('#preview-kind').textContent = t(mode[1], mode[2]);
  renderHomepage();
  renderWork();
  renderHero();
}

document.querySelectorAll('[data-lang]').forEach((button) => button.onclick = () => {
  language = button.dataset.lang;
  localStorage.setItem('lgx-villa-language', language);
  translate();
});
$('#prev-image').onclick = () => showImage(imageIndex - 1);
$('#next-image').onclick = () => showImage(imageIndex + 1);
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showImage(imageIndex + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
window.addEventListener('popstate', showRoute);
window.addEventListener('hashchange', showRoute);
preview.hidden = !mode;
$('#preview-back').href = admin;
$('#studio-link').hidden = !LOCAL;

try {
  const currentMode = mode?.[0];
  const [catalog, classes, info] = await Promise.all([
    getJSON('data/projects.json'),
    currentMode === 'preview' ? localRequest('taxonomy').then((data) => data.taxonomy) : getJSON('data/taxonomy.json'),
    currentMode === 'homepagePreview' ? localRequest('homepage').then((data) => data.homepage) : getJSON('data/homepage.json'),
  ]);
  setTaxonomy(classes);
  homepage = info;
  projects = sortProjects(catalog.projects.filter((p) => p.published !== false));
  if (currentMode === 'orderPreview') {
    const state = await localRequest('order');
    const positions = new Map(state.ids.map((id, index) => [id, index]));
    projects = sortProjects(projects.map((p) => ({
      ...p, order: positions.get(p.id) ?? p.order, featured: state.featured[p.id] ?? p.featured,
    })));
  }
  if (currentMode === 'preview') projectDraft = await draft('get', params.get('preview'));
  if (currentMode === 'folderPreview') {
    projectDraft = await localRequest('image-folders/preview', {
      id: params.get('folderPreview'), fingerprint: params.get('fingerprint'),
    });
  }
  if (projectDraft) {
    if (currentMode === 'preview') admin.searchParams.set('project', projectDraft.id);
    projects = [projectDraft.project, ...projects.filter((p) => p.id !== projectDraft.id)];
    history.replaceState(null, '', '#project/' + projectDraft.id);
  }
} catch {
  projects = null;
}
translate();
showRoute();
