// ===== AUTH SYSTEM =====
const AUTH_USERS_KEY = 'precificacao_users';
const AUTH_SESSION_KEY = 'precificacao_session';

async function hashPassword(password) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password + 'precificacao_salt_2026');
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

function getUsers() {
    try {
        return JSON.parse(localStorage.getItem(AUTH_USERS_KEY)) || [];
    } catch { return []; }
}

function saveUsers(users) {
    localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users));
}

function getSession() {
    try {
        return JSON.parse(localStorage.getItem(AUTH_SESSION_KEY));
    } catch { return null; }
}

function setSession(user) {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({
        email: user.email,
        name: user.name,
        loggedAt: new Date().toISOString()
    }));
}

function clearSession() {
    localStorage.removeItem(AUTH_SESSION_KEY);
}

// ===== DATA STORE (per-user) =====
function getStorageKey() {
    const session = getSession();
    return session ? `precificacao_roupas_${session.email}` : 'precificacao_roupas_v1';
}

function loadProducts() {
    try {
        const data = localStorage.getItem(getStorageKey());
        return data ? JSON.parse(data) : [];
    } catch {
        return [];
    }
}

function saveProducts(products) {
    localStorage.setItem(getStorageKey(), JSON.stringify(products));
}

// ===== CONFIG PERSISTENCE (per-user) =====
function getConfigKey() {
    const session = getSession();
    return session ? `precificacao_config_${session.email}` : 'precificacao_config_v1';
}

function loadConfig() {
    try {
        const data = localStorage.getItem(getConfigKey());
        return data ? JSON.parse(data) : null;
    } catch { return null; }
}

function saveConfig() {
    const config = {
        markup: dom.markupPadrao.value,
        impostos: dom.impostosPadrao.value,
        comissao: dom.comissaoPadrao.value,
        frete: dom.fretePadrao.value
    };
    localStorage.setItem(getConfigKey(), JSON.stringify(config));
}

function applyConfig() {
    const config = loadConfig();
    if (config) {
        dom.markupPadrao.value = config.markup;
        dom.impostosPadrao.value = config.impostos;
        dom.comissaoPadrao.value = config.comissao;
        dom.fretePadrao.value = config.frete;
    }
}

let products = [];
let deleteTargetId = null;

// ===== DOM REFS =====
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const dom = {
    // Dashboard
    totalPecas: $('#totalPecas'),
    custoMedio: $('#custoMedio'),
    margemMedia: $('#margemMedia'),
    precoMedioVenda: $('#precoMedioVenda'),

    // Config
    markupPadrao: $('#markupPadrao'),
    impostosPadrao: $('#impostosPadrao'),
    comissaoPadrao: $('#comissaoPadrao'),
    fretePadrao: $('#fretePadrao'),

    // Table
    emptyState: $('#emptyState'),
    tableWrapper: $('#tableWrapper'),
    productsBody: $('#productsBody'),
    searchInput: $('#searchInput'),
    filterCategoria: $('#filterCategoria'),

    // Product Modal
    modalOverlay: $('#modalOverlay'),
    productModal: $('#productModal'),
    modalTitle: $('#modalTitle'),
    productForm: $('#productForm'),
    productId: $('#productId'),
    nomePeca: $('#nomePeca'),
    codigoPeca: $('#codigoPeca'),
    categoriaPeca: $('#categoriaPeca'),
    colecaoPeca: $('#colecaoPeca'),
    tamanhoPeca: $('#tamanhoPeca'),
    corPeca: $('#corPeca'),
    fornecedorPeca: $('#fornecedorPeca'),
    descricaoPeca: $('#descricaoPeca'),
    precoMetroTecido: $('#precoMetroTecido'),
    metrosUsados: $('#metrosUsados'),
    custoTecidoCalc: $('#custoTecidoCalc'),
    custoAviamentos: $('#custoAviamentos'),
    custoMaoDeObra: $('#custoMaoDeObra'),
    custoOutros: $('#custoOutros'),
    custoSacola: $('#custoSacola'),
    custoFita: $('#custoFita'),
    custoEmbalagemCalc: $('#custoEmbalagemCalc'),
    custoTotalModal: $('#custoTotalModal'),
    markupPeca: $('#markupPeca'),
    precoCalculado: $('#precoCalculado'),
    precoFinal: $('#precoFinal'),
    lucroPreview: $('#lucroPreview'),
    margemPreview: $('#margemPreview'),
    custoTotalComTaxas: $('#custoTotalComTaxas'),

    // Delete Modal
    deleteModalOverlay: $('#deleteModalOverlay'),
    deleteItemName: $('#deleteItemName'),

    // Toast
    toast: $('#toast'),
    toastMessage: $('#toastMessage'),
};

// ===== UTILITY FUNCTIONS =====
function formatCurrency(value) {
    return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: 'BRL'
    }).format(value);
}

function parseNum(value) {
    const n = parseFloat(value);
    return isNaN(n) ? 0 : n;
}

function generateId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

function showToast(message) {
    dom.toastMessage.textContent = message;
    dom.toast.classList.add('active');
    setTimeout(() => dom.toast.classList.remove('active'), 3000);
}

// ===== CALCULATIONS =====
function calcCustoTotal(product) {
    const custoTecido = parseNum(product.precoMetroTecido) * parseNum(product.metrosUsados);
    return custoTecido +
           parseNum(product.custoAviamentos) +
           parseNum(product.custoMaoDeObra) +
           parseNum(product.custoOutros) +
           parseNum(product.custoSacola) +
           parseNum(product.custoFita);
}

function calcPrecoCalculado(custoTotal, markup) {
    return custoTotal * (1 + markup / 100);
}

function calcLucro(precoVenda, custoTotal, impostos, comissao) {
    const taxTotal = precoVenda * (impostos / 100) + precoVenda * (comissao / 100);
    return precoVenda - custoTotal - taxTotal;
}

function calcMargem(lucro, precoVenda) {
    if (precoVenda <= 0) return 0;
    return (lucro / precoVenda) * 100;
}

function calcCustoComTaxas(custoTotal, precoVenda, impostos, comissao) {
    return custoTotal + precoVenda * (impostos / 100) + precoVenda * (comissao / 100);
}

// ===== DASHBOARD UPDATE =====
function updateDashboard() {
    const count = products.length;
    dom.totalPecas.textContent = count;

    if (count === 0) {
        dom.custoMedio.textContent = formatCurrency(0);
        dom.margemMedia.textContent = '0%';
        dom.precoMedioVenda.textContent = formatCurrency(0);
        return;
    }

    const impostos = parseNum(dom.impostosPadrao.value);
    const comissao = parseNum(dom.comissaoPadrao.value);

    let totalCusto = 0;
    let totalMargem = 0;
    let totalPreco = 0;

    products.forEach(p => {
        const custo = calcCustoTotal(p);
        const precoVenda = parseNum(p.precoFinal);
        const lucro = calcLucro(precoVenda, custo, impostos, comissao);
        const margem = calcMargem(lucro, precoVenda);

        totalCusto += custo;
        totalMargem += margem;
        totalPreco += precoVenda;
    });

    dom.custoMedio.textContent = formatCurrency(totalCusto / count);
    dom.margemMedia.textContent = (totalMargem / count).toFixed(1) + '%';
    dom.precoMedioVenda.textContent = formatCurrency(totalPreco / count);

    // Animate values
    animateCards();
}

function animateCards() {
    document.querySelectorAll('.dashboard-card').forEach((card, i) => {
        card.style.animation = 'none';
        card.offsetHeight; // trigger reflow
        card.style.animation = `fadeInUp 0.4s ease ${i * 0.05}s both`;
    });
}

// ===== TABLE RENDERING =====
function renderTable() {
    const searchTerm = dom.searchInput.value.toLowerCase().trim();
    const filterCat = dom.filterCategoria.value;

    let filtered = products.filter(p => {
        const matchSearch = !searchTerm || 
            p.nome.toLowerCase().includes(searchTerm) ||
            (p.codigo && p.codigo.toLowerCase().includes(searchTerm)) ||
            (p.descricao && p.descricao.toLowerCase().includes(searchTerm)) ||
            (p.colecao && p.colecao.toLowerCase().includes(searchTerm)) ||
            (p.cor && p.cor.toLowerCase().includes(searchTerm)) ||
            (p.fornecedor && p.fornecedor.toLowerCase().includes(searchTerm));
        const matchCat = !filterCat || p.categoria === filterCat;
        return matchSearch && matchCat;
    });

    if (products.length === 0) {
        dom.emptyState.style.display = 'block';
        dom.tableWrapper.style.display = 'none';
        return;
    }

    dom.emptyState.style.display = 'none';
    dom.tableWrapper.style.display = 'block';

    const impostos = parseNum(dom.impostosPadrao.value);
    const comissao = parseNum(dom.comissaoPadrao.value);

    dom.productsBody.innerHTML = filtered.map((p, index) => {
        const custo = calcCustoTotal(p);
        const precoVenda = parseNum(p.precoFinal);
        const lucro = calcLucro(precoVenda, custo, impostos, comissao);
        const margem = calcMargem(lucro, precoVenda);

        const lucroClass = lucro >= 0 ? 'profit-positive' : 'profit-negative';
        let margemClass = 'margin-high';
        if (margem < 20) margemClass = 'margin-low';
        else if (margem < 40) margemClass = 'margin-medium';

        return `
            <tr style="animation: fadeInUp 0.3s ease ${index * 0.03}s both;">
                <td class="td-code">${p.codigo ? escapeHtml(p.codigo) : '<span style="color:var(--text-muted)">—</span>'}</td>
                <td class="td-name">
                    ${escapeHtml(p.nome)}
                    ${p.descricao ? `<span class="product-desc">${escapeHtml(p.descricao)}</span>` : ''}
                </td>
                <td class="td-category">
                    <span class="category-badge">${escapeHtml(p.categoria)}</span>
                </td>
                <td class="td-detail">${p.tamanho ? `<span class="size-badge">${escapeHtml(p.tamanho)}</span>` : '<span style="color:var(--text-muted)">—</span>'}</td>
                <td class="td-detail">${p.cor ? escapeHtml(p.cor) : '<span style="color:var(--text-muted)">—</span>'}</td>
                <td class="td-cost">${formatCurrency(parseNum(p.precoMetroTecido) * parseNum(p.metrosUsados))}</td>
                <td class="td-cost">${formatCurrency(parseNum(p.custoAviamentos))}</td>
                <td class="td-cost">${formatCurrency(parseNum(p.custoMaoDeObra))}</td>
                <td class="td-cost">${formatCurrency(parseNum(p.custoOutros))}</td>
                <td class="td-total">${formatCurrency(custo)}</td>
                <td class="td-markup">${parseNum(p.markup).toFixed(0)}%</td>
                <td class="td-price">${formatCurrency(precoVenda)}</td>
                <td class="td-profit ${lucroClass}">${formatCurrency(lucro)}</td>
                <td class="td-margin">
                    <span class="margin-badge ${margemClass}">${margem.toFixed(1)}%</span>
                </td>
                <td class="td-actions">
                    <div class="action-btns">
                        <button class="btn-icon" onclick="editProduct('${p.id}')" title="Editar">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
                                <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/>
                                <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z"/>
                            </svg>
                        </button>
                        <button class="btn-icon btn-delete" onclick="confirmDelete('${p.id}')" title="Excluir">
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="15" height="15">
                                <polyline points="3 6 5 6 21 6"/>
                                <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2"/>
                            </svg>
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');

    // Show message if no results
    if (filtered.length === 0 && products.length > 0) {
        dom.productsBody.innerHTML = `
            <tr>
                <td colspan="15" style="text-align: center; padding: 40px; color: var(--text-muted);">
                    Nenhuma peça encontrada com os filtros aplicados.
                </td>
            </tr>
        `;
    }
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// ===== MODAL HANDLING =====
function openModal(isEdit = false) {
    dom.modalTitle.textContent = isEdit ? 'Editar Peça' : 'Nova Peça';
    dom.modalOverlay.classList.add('active');
    document.body.style.overflow = 'hidden';

    if (!isEdit) {
        dom.productForm.reset();
        dom.productId.value = '';
        dom.markupPeca.value = dom.markupPadrao.value;
        dom.precoMetroTecido.value = 0;
        dom.metrosUsados.value = 0;
        dom.custoAviamentos.value = 0;
        dom.custoMaoDeObra.value = 0;
        dom.custoOutros.value = 0;
        dom.custoSacola.value = 0;
        dom.custoFita.value = 0;
        dom.precoFinal.value = 0;
        updateModalCalculations();
    }

    setTimeout(() => dom.nomePeca.focus(), 300);
}

function closeModal() {
    dom.modalOverlay.classList.remove('active');
    document.body.style.overflow = '';
}

function updateModalCalculations() {
    const precoMetro = parseNum(dom.precoMetroTecido.value);
    const metros = parseNum(dom.metrosUsados.value);
    const custoTecido = precoMetro * metros;
    const custoAviamentos = parseNum(dom.custoAviamentos.value);
    const custoMaoDeObra = parseNum(dom.custoMaoDeObra.value);
    const custoOutros = parseNum(dom.custoOutros.value);
    const custoSacola = parseNum(dom.custoSacola.value);
    const custoFita = parseNum(dom.custoFita.value);
    const markup = parseNum(dom.markupPeca.value);
    const impostos = parseNum(dom.impostosPadrao.value);
    const comissao = parseNum(dom.comissaoPadrao.value);
    const frete = parseNum(dom.fretePadrao.value);

    // Display calculated sub-totals
    dom.custoTecidoCalc.value = formatCurrency(custoTecido);
    const custoEmbalagem = custoSacola + custoFita;
    dom.custoEmbalagemCalc.value = formatCurrency(custoEmbalagem);

    const custoTotal = custoTecido + custoAviamentos + custoMaoDeObra + custoOutros + custoSacola + custoFita + frete;
    const precoCalculado = calcPrecoCalculado(custoTotal, markup);

    dom.custoTotalModal.textContent = formatCurrency(custoTotal);
    dom.precoCalculado.value = formatCurrency(precoCalculado);

    // Auto-fill preço final if it's 0 or hasn't been manually set
    const precoFinalAtual = parseNum(dom.precoFinal.value);
    if (precoFinalAtual === 0 || !dom.precoFinal.dataset.manuallySet) {
        dom.precoFinal.value = precoCalculado.toFixed(2);
    }

    const precoFinal = parseNum(dom.precoFinal.value);
    const custoComTaxas = calcCustoComTaxas(custoTotal, precoFinal, impostos, comissao);
    const lucro = calcLucro(precoFinal, custoTotal, impostos, comissao);
    const margem = calcMargem(lucro, precoFinal);

    dom.lucroPreview.textContent = formatCurrency(lucro);
    dom.lucroPreview.style.color = lucro >= 0 ? 'var(--accent-green)' : 'var(--accent-red)';
    dom.margemPreview.textContent = margem.toFixed(1) + '%';
    dom.margemPreview.style.color = margem >= 40 ? 'var(--accent-green)' : margem >= 20 ? 'var(--accent-orange)' : 'var(--accent-red)';
    dom.custoTotalComTaxas.textContent = formatCurrency(custoComTaxas);
}

// ===== PRODUCT CRUD =====
function saveProduct(e) {
    e.preventDefault();

    const id = dom.productId.value || generateId();
    const isEdit = !!dom.productId.value;

    const product = {
        id,
        nome: dom.nomePeca.value.trim(),
        codigo: dom.codigoPeca.value.trim(),
        categoria: dom.categoriaPeca.value,
        colecao: dom.colecaoPeca.value.trim(),
        tamanho: dom.tamanhoPeca.value,
        cor: dom.corPeca.value.trim(),
        fornecedor: dom.fornecedorPeca.value.trim(),
        descricao: dom.descricaoPeca.value.trim(),
        precoMetroTecido: parseNum(dom.precoMetroTecido.value),
        metrosUsados: parseNum(dom.metrosUsados.value),
        custoAviamentos: parseNum(dom.custoAviamentos.value),
        custoMaoDeObra: parseNum(dom.custoMaoDeObra.value),
        custoOutros: parseNum(dom.custoOutros.value),
        custoSacola: parseNum(dom.custoSacola.value),
        custoFita: parseNum(dom.custoFita.value),
        markup: parseNum(dom.markupPeca.value),
        precoFinal: parseNum(dom.precoFinal.value),
        updatedAt: new Date().toISOString()
    };

    if (isEdit) {
        const index = products.findIndex(p => p.id === id);
        if (index !== -1) products[index] = product;
    } else {
        product.createdAt = new Date().toISOString();
        products.push(product);
    }

    saveProducts(products);
    closeModal();
    renderTable();
    updateDashboard();
    showToast(isEdit ? 'Peça atualizada com sucesso!' : 'Peça adicionada com sucesso!');
}

function editProduct(id) {
    const product = products.find(p => p.id === id);
    if (!product) return;

    dom.productId.value = product.id;
    dom.nomePeca.value = product.nome;
    dom.codigoPeca.value = product.codigo || '';
    dom.categoriaPeca.value = product.categoria;
    dom.colecaoPeca.value = product.colecao || '';
    dom.tamanhoPeca.value = product.tamanho || '';
    dom.corPeca.value = product.cor || '';
    dom.fornecedorPeca.value = product.fornecedor || '';
    dom.descricaoPeca.value = product.descricao || '';
    dom.precoMetroTecido.value = product.precoMetroTecido || 0;
    dom.metrosUsados.value = product.metrosUsados || 0;
    dom.custoAviamentos.value = product.custoAviamentos;
    dom.custoMaoDeObra.value = product.custoMaoDeObra;
    dom.custoOutros.value = product.custoOutros;
    dom.custoSacola.value = product.custoSacola || 0;
    dom.custoFita.value = product.custoFita || 0;
    dom.markupPeca.value = product.markup;
    dom.precoFinal.value = product.precoFinal;
    dom.precoFinal.dataset.manuallySet = 'true';

    updateModalCalculations();
    openModal(true);
}

function confirmDelete(id) {
    const product = products.find(p => p.id === id);
    if (!product) return;

    deleteTargetId = id;
    dom.deleteItemName.textContent = product.nome;
    dom.deleteModalOverlay.classList.add('active');
    document.body.style.overflow = 'hidden';
}

function deleteProduct() {
    if (!deleteTargetId) return;

    products = products.filter(p => p.id !== deleteTargetId);
    saveProducts(products);

    dom.deleteModalOverlay.classList.remove('active');
    document.body.style.overflow = '';
    deleteTargetId = null;

    renderTable();
    updateDashboard();
    showToast('Peça excluída com sucesso!');
}

// ===== EXPORT CSV =====
function exportCSV() {
    if (products.length === 0) {
        showToast('Nenhuma peça para exportar!');
        return;
    }

    const impostos = parseNum(dom.impostosPadrao.value);
    const comissao = parseNum(dom.comissaoPadrao.value);

    const headers = [
        'Código', 'Nome', 'Categoria', 'Coleção', 'Tamanho', 'Cor', 'Fornecedor', 'Descrição',
        'Preço Metro Tecido (R$)', 'Metros Usados', 'Custo Tecido (R$)',
        'Aviamentos (R$)', 'Mão de Obra (R$)', 'Outros Custos (R$)',
        'Sacola (R$)', 'Fita (R$)',
        'Custo Total (R$)', 'Markup (%)', 'Preço Venda (R$)',
        'Lucro (R$)', 'Margem (%)'
    ];

    const rows = products.map(p => {
        const custo = calcCustoTotal(p);
        const precoVenda = parseNum(p.precoFinal);
        const lucro = calcLucro(precoVenda, custo, impostos, comissao);
        const margem = calcMargem(lucro, precoVenda);
        const custoTecido = parseNum(p.precoMetroTecido) * parseNum(p.metrosUsados);

        return [
            `"${p.codigo || ''}"`,
            `"${p.nome}"`,
            p.categoria,
            `"${p.colecao || ''}"`,
            p.tamanho || '',
            `"${p.cor || ''}"`,
            `"${p.fornecedor || ''}"`,
            `"${p.descricao || ''}"`,
            (p.precoMetroTecido || 0).toFixed(2).replace('.', ','),
            (p.metrosUsados || 0).toFixed(2).replace('.', ','),
            custoTecido.toFixed(2).replace('.', ','),
            p.custoAviamentos.toFixed(2).replace('.', ','),
            p.custoMaoDeObra.toFixed(2).replace('.', ','),
            p.custoOutros.toFixed(2).replace('.', ','),
            (p.custoSacola || 0).toFixed(2).replace('.', ','),
            (p.custoFita || 0).toFixed(2).replace('.', ','),
            custo.toFixed(2).replace('.', ','),
            p.markup.toFixed(0),
            precoVenda.toFixed(2).replace('.', ','),
            lucro.toFixed(2).replace('.', ','),
            margem.toFixed(1).replace('.', ',')
        ].join(';');
    });

    // BOM for Excel encoding
    const bom = '\uFEFF';
    const csv = bom + headers.join(';') + '\n' + rows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.download = `precificacao_roupas_${new Date().toISOString().slice(0,10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);

    showToast('Arquivo CSV exportado com sucesso!');
}

// ===== AUTH UI =====
const authScreen = $('#authScreen');
const appContent = $('#appContent');
const loginForm = $('#loginForm');
const signupForm = $('#signupForm');
const loginError = $('#loginError');
const signupError = $('#signupError');

function showAuthError(el, msg) {
    el.textContent = msg;
    el.classList.add('visible');
    setTimeout(() => { el.classList.remove('visible'); el.textContent = ''; }, 4000);
}

function showApp(session) {
    authScreen.style.display = 'none';
    appContent.style.display = 'block';

    // Update user info in header
    const userName = $('#userName');
    const userAvatar = $('#userAvatar');
    userName.textContent = session.name;
    userAvatar.textContent = session.name.charAt(0).toUpperCase();

    // Load user-specific products and config
    applyConfig();
    products = loadProducts();
    renderTable();
    updateDashboard();

    // Page load animation
    document.querySelectorAll('.dashboard-card').forEach((card, i) => {
        card.style.animation = `fadeInUp 0.5s ease ${i * 0.08}s both`;
    });
}

function showAuth() {
    authScreen.style.display = 'flex';
    appContent.style.display = 'none';
    loginForm.style.display = 'block';
    signupForm.style.display = 'none';
}

// Toggle between login and signup
$('#goToSignup').addEventListener('click', (e) => {
    e.preventDefault();
    loginForm.style.display = 'none';
    signupForm.style.display = 'block';
    signupForm.style.animation = 'authFadeIn 0.3s ease both';
});

$('#goToLogin').addEventListener('click', (e) => {
    e.preventDefault();
    signupForm.style.display = 'none';
    loginForm.style.display = 'block';
    loginForm.style.animation = 'authFadeIn 0.3s ease both';
});

// Toggle password visibility
document.querySelectorAll('.auth-toggle-pass').forEach(btn => {
    btn.addEventListener('click', () => {
        const targetId = btn.dataset.target;
        const input = document.getElementById(targetId);
        if (input.type === 'password') {
            input.type = 'text';
            btn.style.color = 'var(--accent-primary)';
        } else {
            input.type = 'password';
            btn.style.color = '';
        }
    });
});

// Signup
signupForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = $('#signupName').value.trim();
    const email = $('#signupEmail').value.trim().toLowerCase();
    const password = $('#signupPassword').value;
    const confirmPass = $('#signupPasswordConfirm').value;

    if (password !== confirmPass) {
        showAuthError(signupError, 'As senhas não coincidem.');
        return;
    }

    const users = getUsers();
    if (users.find(u => u.email === email)) {
        showAuthError(signupError, 'Este e-mail já está cadastrado.');
        return;
    }

    const hashedPass = await hashPassword(password);
    const newUser = { name, email, password: hashedPass, createdAt: new Date().toISOString() };
    users.push(newUser);
    saveUsers(users);
    setSession(newUser);
    showApp(newUser);
    showToast(`Bem-vinda(o), ${name}! Conta criada com sucesso.`);
});

// Login
loginForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = $('#loginEmail').value.trim().toLowerCase();
    const password = $('#loginPassword').value;

    const users = getUsers();
    const user = users.find(u => u.email === email);

    if (!user) {
        showAuthError(loginError, 'E-mail não encontrado.');
        return;
    }

    const hashedPass = await hashPassword(password);
    if (user.password !== hashedPass) {
        showAuthError(loginError, 'Senha incorreta.');
        return;
    }

    setSession(user);
    showApp(user);
    showToast(`Bem-vinda(o) de volta, ${user.name}!`);
});

// Logout
$('#btnLogout').addEventListener('click', () => {
    clearSession();
    products = [];
    showAuth();
});

// ===== CHANGE PASSWORD =====
const changePassOverlay = $('#changePassOverlay');
const changePassForm = $('#changePassForm');
const changePassError = $('#changePassError');

function openChangePass() {
    changePassForm.reset();
    changePassError.classList.remove('visible');
    changePassError.textContent = '';
    changePassOverlay.classList.add('active');
    document.body.style.overflow = 'hidden';
    setTimeout(() => $('#currentPassword').focus(), 300);
}

function closeChangePass() {
    changePassOverlay.classList.remove('active');
    document.body.style.overflow = '';
}

$('#btnChangePassword').addEventListener('click', openChangePass);
$('#btnCloseChangePass').addEventListener('click', closeChangePass);
$('#btnCancelChangePass').addEventListener('click', closeChangePass);
changePassOverlay.addEventListener('click', (e) => {
    if (e.target === changePassOverlay) closeChangePass();
});

changePassForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const session = getSession();
    if (!session) return;

    const currentPass = $('#currentPassword').value;
    const newPass = $('#newPassword').value;
    const confirmPass = $('#confirmNewPassword').value;

    if (newPass !== confirmPass) {
        showAuthError(changePassError, 'As novas senhas não coincidem.');
        return;
    }

    if (newPass.length < 6) {
        showAuthError(changePassError, 'A nova senha deve ter no mínimo 6 caracteres.');
        return;
    }

    const users = getUsers();
    const user = users.find(u => u.email === session.email);
    if (!user) return;

    const hashedCurrent = await hashPassword(currentPass);
    if (user.password !== hashedCurrent) {
        showAuthError(changePassError, 'Senha atual incorreta.');
        return;
    }

    const hashedNew = await hashPassword(newPass);
    user.password = hashedNew;
    saveUsers(users);
    closeChangePass();
    showToast('Senha alterada com sucesso!');
});

// ===== EVENT LISTENERS =====
// Add / Save product
$('#btnAddProduct').addEventListener('click', () => openModal(false));
dom.productForm.addEventListener('submit', saveProduct);

// Close modals
$('#btnCloseModal').addEventListener('click', closeModal);
$('#btnCancelModal').addEventListener('click', closeModal);
dom.modalOverlay.addEventListener('click', (e) => {
    if (e.target === dom.modalOverlay) closeModal();
});

// Delete modal
$('#btnCancelDelete').addEventListener('click', () => {
    dom.deleteModalOverlay.classList.remove('active');
    document.body.style.overflow = '';
    deleteTargetId = null;
});
$('#btnConfirmDelete').addEventListener('click', deleteProduct);
dom.deleteModalOverlay.addEventListener('click', (e) => {
    if (e.target === dom.deleteModalOverlay) {
        dom.deleteModalOverlay.classList.remove('active');
        document.body.style.overflow = '';
        deleteTargetId = null;
    }
});

// Export
$('#btnExport').addEventListener('click', exportCSV);

// Search & Filter
dom.searchInput.addEventListener('input', renderTable);
dom.filterCategoria.addEventListener('change', renderTable);

// Cost inputs - update modal calculations in real-time
const costInputs = [
    dom.precoMetroTecido, dom.metrosUsados,
    dom.custoAviamentos, dom.custoMaoDeObra,
    dom.custoOutros, dom.custoSacola, dom.custoFita,
    dom.markupPeca
];
costInputs.forEach(input => {
    input.addEventListener('input', () => {
        dom.precoFinal.dataset.manuallySet = '';
        updateModalCalculations();
    });
});

// Manual price override
dom.precoFinal.addEventListener('input', () => {
    dom.precoFinal.dataset.manuallySet = 'true';
    updateModalCalculations();
});

// Config changes update everything
[dom.markupPadrao, dom.impostosPadrao, dom.comissaoPadrao, dom.fretePadrao].forEach(input => {
    input.addEventListener('input', () => {
        saveConfig();
        renderTable();
        updateDashboard();
    });
});

// Keyboard shortcut: Escape to close modals
document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        if (changePassOverlay.classList.contains('active')) {
            closeChangePass();
        } else if (dom.deleteModalOverlay.classList.contains('active')) {
            dom.deleteModalOverlay.classList.remove('active');
            document.body.style.overflow = '';
            deleteTargetId = null;
        } else if (dom.modalOverlay.classList.contains('active')) {
            closeModal();
        }
    }
});

// ===== CSS ANIMATION KEYFRAMES (injected) =====
const style = document.createElement('style');
style.textContent = `
    @keyframes fadeInUp {
        from {
            opacity: 0;
            transform: translateY(12px);
        }
        to {
            opacity: 1;
            transform: translateY(0);
        }
    }
`;
document.head.appendChild(style);

// ===== INIT =====
function init() {
    const session = getSession();
    if (session) {
        showApp(session);
    } else {
        showAuth();
    }
}

init();
