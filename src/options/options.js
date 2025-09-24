// options.js


function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.assign(node, props);
    for (const c of children) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    return node;
}


function rowView(model) {
    const name = el('input', { type: 'text', placeholder: 'e.g., Finance', value: model.name || '' });
    const kws = el('input', { type: 'text', placeholder: 'e.g., stock, bond, dividend', value: (model.keywords || []).join(', ') });
    const del = el('button', { className: 'icon', title: 'Delete', type: 'button' }, ['🗑️']);
    const row = el('div', { className: 'row' }, [name, kws, del]);


    del.addEventListener('click', () => row.remove());


    return {
        node: row,
        get value() {
            return {
                id: model.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
                name: name.value.trim(),
                keywords: kws.value.split(',').map(s => s.trim()).filter(Boolean)
            };
        }
    };
}


async function load() {
    return new Promise((resolve) => {
        chrome.storage.sync.get({ tags: [] }, (data) => resolve(data.tags || []));
    });
}


async function save(tags) {
    return new Promise((resolve) => {
        chrome.storage.sync.set({ tags }, () => resolve());
    });
}


function render(tags) {
    const rowsHost = document.getElementById('rows');
    rowsHost.innerHTML = '';
    const views = [];
    for (const t of tags) {
        const v = rowView(t);
        rowsHost.appendChild(v.node);
        views.push(v);
    }
    return views;
}


async function init() {
    const status = document.getElementById('status');
    const addBtn = document.getElementById('add');
    const saveBtn = document.getElementById('save');
    let views = render(await load());


    addBtn.addEventListener('click', () => {
        const v = rowView({ name: '', keywords: [] });
        document.getElementById('rows').appendChild(v.node);
        views.push(v);
    });


    saveBtn.addEventListener('click', async () => {
        const tags = views.map(v => v.value).filter(t => t.name && t.keywords.length);
        await save(tags);
        status.textContent = 'Saved!';
        setTimeout(() => status.textContent = '', 1500);
    });
}


document.addEventListener('DOMContentLoaded', init);