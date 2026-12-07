import {
  LOCAL, ROOT, $, album, categoryText, description, draft, el, getJSON, imageURL,
  localRequest, locationText, role, setTaxonomy, sortProjects, taxonomy, title,
} from './core.js?v=20261017-types1';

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
let activeBudget = params.get('budget') || 'all';
let projects;
let homepage;
let projectDraft;
let opened;
let pictures = [];
let imageIndex = 0;
let galleryTicket = 0;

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
    link.textContent = projectTitle(chosen);
    link.href = '#project/' + chosen.id;
  }
}

function renderWork() {
  const filters = [
    { id: 'all', name: '全部作品', englishName: 'All projects' },
    ...taxonomy.groups.flatMap(({ id }) => taxonomy.categories.filter((item) => item.parentId === id)),
  ];
  if (!filters.some(({ id }) => id === activeBudget)) activeBudget = 'all';
  const filterList = $('#budget-list');
  filterList.replaceChildren(...filters.map((choice) => {
    const count = projects?.filter((project) => choice.id === 'all' || project.categoryId === choice.id).length;
    const control = el('button', undefined, 'budget-button');
    control.type = 'button';
    control.dataset.id = choice.id;
    control.setAttribute('aria-pressed', activeBudget === choice.id);
    control.append(el('span', t(choice.name, choice.englishName || choice.name)),
      el('span', count === undefined ? '' : String(count), 'count'));
    control.onclick = () => {
      const scrollLeft = filterList.scrollLeft;
      const pinned = filterList.getBoundingClientRect().top <= 1;
      activeBudget = choice.id;
      const url = new URL(location.href);
      if (activeBudget === 'all') url.searchParams.delete('budget');
      else url.searchParams.set('budget', activeBudget);
      history.replaceState(null, '', url);
      renderWork();
      if (pinned) $('#budget-start').scrollIntoView({ behavior: 'instant' });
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
  const matches = projects.filter((p) => activeBudget === 'all' || p.categoryId === activeBudget);
  status.textContent = matches.length
    ? t(`${matches.length} 个项目`, `${matches.length} ${matches.length === 1 ? 'project' : 'projects'}`)
    : t('该分类暂无作品', 'No projects in this category yet');
  $('#project-list').replaceChildren(...matches.map((project) => {
    const card = el('button', undefined, 'project-card');
    card.type = 'button';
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
    card.append(cover, el('span', categoryText(project, language), 'project-card-budget'),
      el('strong', projectTitle(project)), el('span', locationText(project, language), 'muted'));
    card.onclick = () => { location.hash = 'project/' + project.id; };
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
    image.loading = 'lazy';
    if (picture.width && picture.height) {
      image.width = picture.width;
      image.height = picture.height;
    }
    button.append(image);
    button.onclick = () => { showImage(index); viewer.showModal(); };
    figure.append(button);
    if (localized(picture.caption)) figure.append(el('figcaption', localized(picture.caption)));
    return figure;
  }));
}

async function openProject(project) {
  const ticket = ++galleryTicket;
  opened = project;
  pictures = [];
  $('#project-budget').textContent = [categoryText(project, language),
    project.sample && t('概念方案', 'Concept design')].filter(Boolean).join(' · ');
  $('#project-title').textContent = projectTitle(project);
  $('#project-location').textContent = locationText(project, language);
  $('#project-meta').textContent = [role(project, language), project.year].filter(Boolean).join(' · ');
  $('#project-description').textContent = description(project, language) || '';
  for (const id of ['project-location', 'project-meta', 'project-description']) {
    const field = document.getElementById(id);
    field.hidden = !field.textContent;
  }
  renderPictures();
  if (!detail.open) detail.showModal();
  const status = $('#gallery-status');
  status.textContent = t('正在读取相册…', 'Loading gallery…');
  try {
    const data = projectDraft?.id === project.id ? projectDraft.album
      : albums.get(project.id) || await album(project);
    if (ticket !== galleryTicket || !detail.open) return;
    albums.set(project.id, data);
    pictures = data.images;
    status.textContent = pictures.length ? '' : t('暂无项目图片', 'No project images yet');
    renderPictures();
  } catch {
    if (ticket === galleryTicket) status.textContent = t('相册未能读取，请关闭项目后重试。', 'The gallery could not be loaded. Close and reopen the project.');
  }
}

function showImage(index) {
  const total = pictures.length;
  if (!total) return;
  imageIndex = (index + total) % total;
  const picture = pictures[imageIndex];
  $('#viewer-image').src = imageURL(picture.src);
  $('#viewer-image').alt = localized(picture.caption) || projectTitle(opened);
  $('#viewer-count').textContent = `${imageIndex + 1} / ${total}`;
  $('#viewer-caption').textContent = localized(picture.caption);
  $('#prev-image').disabled = $('#next-image').disabled = total < 2;
}

function showRoute() {
  const id = location.hash.startsWith('#project/') ? location.hash.slice(9) : '';
  const project = projects?.find((p) => p.id === id);
  if (project) void openProject(project);
  else if (detail.open) detail.close();
}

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
detail.addEventListener('close', () => {
  galleryTicket++;
  if (projectDraft) {
    location.assign(admin);
  } else if (location.hash.startsWith('#project/')) {
    history.replaceState(null, '', '#work');
  }
});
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
    projects = [projectDraft.project, ...projects.filter((p) => p.id !== projectDraft.id)];
    history.replaceState(null, '', '#project/' + projectDraft.id);
  }
} catch {
  projects = null;
}
translate();
showRoute();
