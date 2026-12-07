import { budgets } from './budgets.mjs';

const $ = (selector) => document.querySelector(selector);
const detail = $('#project-detail');
const viewer = $('#image-viewer');
const local = document.documentElement.hasAttribute('data-local');
const previewId = local ? new URLSearchParams(location.search).get('preview') : null;
const rootUrl = new URL('../', import.meta.url);
let language = localStorage.getItem('lgx-villa-language') === 'en' ? 'en' : 'zh';
let activeBudget = budgets.find(({ id }) => id === new URLSearchParams(location.search).get('budget'))?.id ?? 'all';
let projects;
let team;
let opened;
let imageIndex = 0;

const t = (zh, en) => language === 'en' ? en : zh;
const localized = (value) => value[language] || value.zh;
const projectText = (item, key) => t(item[key], item[key + 'En'] || item[key]);
const budgetName = (id) => budgets.find((item) => item.id === id)?.[language];
const media = (id) => new URL('media/' + id, rootUrl).href;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content) node.textContent = content;
  if (className) node.className = className;
  return node;
}

function renderTeam() {
  const list = $('#team-members');
  if (!team) return;
  $('#team-title').textContent = localized(team.heading);
  list.replaceChildren(...team.members.map((member) => {
    const card = element('article');
    card.append(element('h3', localized(member.name)), element('p', localized(member.role), 'team-role'));
    localized(member.bio).split('\n').filter((line) => line.trim()).forEach((line) => card.append(element('p', line)));
    if (member.url) {
      const link = element('a', localized(member.link), 'text-link');
      link.href = member.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      card.append(link);
    }
    return card;
  }));
}

function renderWork() {
  $('#budget-list').replaceChildren(...[{ id: 'all', zh: '全部作品', en: 'All projects' }, ...budgets].map((item) => {
    const count = projects?.filter((project) => item.id === 'all' || project.budget === item.id).length;
    const button = element('button', undefined, 'budget-button');
    button.type = 'button';
    button.dataset.id = item.id;
    button.setAttribute('aria-pressed', String(activeBudget === item.id));
    button.append(element('span', localized(item)), element('span', count === undefined ? '' : String(count), 'count'));
    button.addEventListener('click', () => {
      activeBudget = item.id;
      const url = new URL(location.href);
      if (item.id === 'all') url.searchParams.delete('budget');
      else url.searchParams.set('budget', item.id);
      history.replaceState(null, '', url);
      renderWork();
      $('#budget-list').querySelector(`[data-id="${item.id}"]`).focus({ preventScroll: true });
    });
    return button;
  }));
  const list = $('#project-list');
  const status = $('#results-status');
  if (projects === undefined) {
    status.textContent = t('正在读取项目…', 'Loading projects…');
    return;
  }
  if (projects === null) {
    status.textContent = t('项目暂时无法读取，请刷新页面重试。', 'Projects are unavailable. Please refresh to try again.');
    return;
  }
  const matches = projects.filter((item) => activeBudget === 'all' || activeBudget === item.budget);
  $('#sample-notice').hidden = !projects.some((item) => item.sample);
  status.textContent = matches.length ? t(`${matches.length} 个项目`, `${matches.length} ${matches.length === 1 ? 'project' : 'projects'}`)
    : activeBudget === 'all'
      ? t('作品待补充', 'Projects will be added here')
      : t(`${budgetName(activeBudget)} · 暂无作品`, `${budgetName(activeBudget)} · No projects yet`);
  list.replaceChildren(...matches.map((item) => {
    const card = element('button', undefined, 'project-card');
    card.type = 'button';
    const cover = element('div', undefined, 'project-cover');
    if (item.gallery.length) {
      const image = element('img');
      image.src = media(item.gallery[0].id);
      image.alt = '';
      image.loading = 'lazy';
      cover.append(image);
    } else {
      cover.classList.add('no-cover');
      cover.textContent = t('暂无项目图片', 'No project images yet');
    }
    const category = budgetName(item.budget) + (item.sample ? t(' · 测试项目', ' · Test project') : '');
    card.append(cover, element('span', category, 'project-card-budget'),
      element('strong', projectText(item, 'title')), element('span', projectText(item, 'location'), 'muted'));
    card.addEventListener('click', () => openProject(item));
    return card;
  }));
}

function openProject(item) {
  opened = item;
  $('#project-budget').textContent = budgetName(item.budget) + (item.sample ? t(' · 测试项目', ' · Test project') : '');
  $('#project-title').textContent = projectText(item, 'title');
  for (const [id, key] of [['project-location', 'location'], ['project-description', 'description']]) {
    const node = document.getElementById(id);
    node.textContent = projectText(item, key);
    node.hidden = !node.textContent;
  }
  $('#project-gallery').replaceChildren(...item.gallery.map((picture, index) => {
    const figure = element('figure');
    const button = element('button');
    button.type = 'button';
    button.setAttribute('aria-label', t(`查看第 ${index + 1} 张图片`, `View image ${index + 1}`));
    const image = element('img');
    image.src = media(picture.id);
    image.alt = picture.caption || projectText(item, 'title');
    image.loading = 'lazy';
    button.append(image);
    button.addEventListener('click', () => {
      showImage(index);
      viewer.showModal();
    });
    figure.append(button);
    if (picture.caption) figure.append(element('figcaption', picture.caption));
    return figure;
  }));
  if (!detail.open) detail.showModal();
}

function showImage(index) {
  const total = opened.gallery.length;
  imageIndex = (index + total) % total;
  const picture = opened.gallery[imageIndex];
  $('#viewer-image').src = media(picture.id);
  $('#viewer-image').alt = picture.caption || projectText(opened, 'title');
  $('#viewer-count').textContent = `${imageIndex + 1} / ${total}`;
  $('#viewer-caption').textContent = picture.caption;
  $('#prev-image').disabled = $('#next-image').disabled = total < 2;
}

function translate() {
  document.documentElement.lang = t('zh-CN', 'en');
  document.title = t('LGX 私宅别墅设计', 'LGX Private Residences');
  document.querySelectorAll('[data-zh]').forEach((node) => { node.textContent = localized(node.dataset); });
  document.querySelectorAll('[data-lang]').forEach((node) => node.setAttribute('aria-pressed', String(node.dataset.lang === language)));
  renderTeam();
  renderWork();
}

async function get(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Could not load ' + url);
  return response.json();
}

document.querySelectorAll('[data-lang]').forEach((button) => button.addEventListener('click', () => {
  language = button.dataset.lang;
  localStorage.setItem('lgx-villa-language', language);
  translate();
}));
$('#prev-image').addEventListener('click', () => showImage(imageIndex - 1));
$('#next-image').addEventListener('click', () => showImage(imageIndex + 1));
viewer.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    showImage(imageIndex + (event.key === 'ArrowLeft' ? -1 : 1));
  }
});
$('#preview').hidden = !previewId;
$('#studio-link').hidden = !local;
translate();

const [workResult, teamResult] = await Promise.allSettled([
  get(local ? '/api/works' + (previewId ? '?preview=' + encodeURIComponent(previewId) : '') : new URL('data/works.json', rootUrl)),
  get(new URL('data/team.json', rootUrl)),
]);
projects = workResult.status === 'fulfilled' ? workResult.value.projects : null;
team = teamResult.status === 'fulfilled' ? teamResult.value : null;
renderWork();
if (team) renderTeam();
else $('#team-members').textContent = t('团队资料暂时无法读取。', 'The team introduction is unavailable.');
if (previewId && projects?.length) openProject(projects[0]);
