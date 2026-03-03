// 🌟 1. 核心網域設定
const API_BASE = "https://stock-api.joyboydb.dpdns.org"; 
let currentUser = "";
let isLoginMode = true;
let userGroups = [];
let currentGroupSymbols = [];
let previousVolumes = {}; // 計算單量
let charts = {};
let activeSymbol = "";
let stockSortable = null;
let ws = null;

// ================= 1. 帳號與登入邏輯 =================
function toggleAuthMode() {
    isLoginMode = !isLoginMode;
    document.getElementById('login-btn').style.display = isLoginMode ? 'block' : 'none';
    document.getElementById('reg-btn').style.display = isLoginMode ? 'none' : 'block';
    document.querySelector('.auth-toggle').innerText = isLoginMode ? '還沒有帳號？點此註冊' : '已有帳號？返回登入';
}

async function handleLogin() {
    const u = document.getElementById('auth-user').value;
    const p = document.getElementById('auth-pass').value;
    if(!u || !p) return alert("請輸入帳號密碼");
    
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/login`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: u, password: p })
        });
        if(res.ok) {
            currentUser = u;
            document.getElementById('login-screen').style.display = 'none';
            document.getElementById('main-app').style.display = 'block';
            startApp();
        } else { const err = await res.json(); alert(err.error); }
    } catch(e) { alert("無法連線到伺服器，請檢查後端 Docker 與 Tunnel 是否正常"); }
}

async function handleRegister() {
    const u = document.getElementById('auth-user').value;
    const p = document.getElementById('auth-pass').value;
    if(!u || !p) return alert("請輸入帳號密碼");
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/register`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();
        alert(data.message || data.error);
        if(res.ok) toggleAuthMode();
    } catch(e) { alert("連線錯誤"); }
}

async function openSettings() {
    const oldUser = prompt("【修改帳號密碼】\n請輸入「原帳號」：", currentUser);
    if(!oldUser) return;
    const oldPass = prompt("請輸入「原密碼」進行驗證：");
    if(!oldPass) return;
    const newUser = prompt("請輸入「新帳號」：", oldUser);
    if(!newUser) return;
    const newPass = prompt("請輸入「新密碼」：");
    if(!newPass) return;

    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/user/update`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ old_username: oldUser, old_password: oldPass, new_username: newUser, new_password: newPass })
        });
        const data = await res.json();
        alert(data.message || data.error);
        if(res.ok) location.reload();
    } catch(e) { alert("連線錯誤"); }
}

// ================= 2. 主程式與報價連線 =================
function startApp() {
    initApp();
    if(ws) ws.close(); 
    
    // 🌟 核心修正：WebSocket 必須轉換 API_BASE 為 wss:// 協定
    const wsHost = API_BASE.replace("https://", "wss://");
    ws = new WebSocket(`${wsHost}/ws/${currentUser}`);
    
    ws.onmessage = function(event) {
        const response = JSON.parse(event.data);
        if (response.type === "quotes") {
            const data = response.data;
            currentGroupSymbols.forEach(symbol => {
                const q = data[symbol];
                if (q && q.price !== 0) {
                    const currentPrice = q.price;
                    const prevClose = q.prev_close;
                    const diff = (currentPrice - prevClose).toFixed(2);
                    const pct = prevClose !== 0 ? ((diff / prevClose) * 100).toFixed(2) : 0;
                    
                    const color = diff > 0 ? "up" : (diff < 0 ? "down" : "flat");
                    const arrow = diff > 0 ? "▲" : (diff < 0 ? "▼" : "");

                    const currentTotalVol = q.volume || 0;
                    const lastTotalVol = previousVolumes[symbol];
                    let singleVol = 0;
                    if (lastTotalVol !== undefined) { singleVol = currentTotalVol - lastTotalVol; }
                    previousVolumes[symbol] = currentTotalVol;

                    const pEl = document.getElementById(`price-${symbol}`);
                    const cEl = document.getElementById(`change-${symbol}`);
                    const tEl = document.getElementById(`pct-${symbol}`);
                    const vEl = document.getElementById(`vol-${symbol}`);
                    const svEl = document.getElementById(`svol-${symbol}`);

                    if(pEl) {
                        pEl.innerText = currentPrice; pEl.className = `price ${color}`;
                        cEl.innerText = `${arrow} ${Math.abs(diff)}`; cEl.className = `change ${color}`;
                        tEl.innerText = (diff > 0 ? '+' : '') + pct + "%"; tEl.className = `change-pct ${color}`;
                        if(vEl) vEl.innerText = currentTotalVol;
                        if(svEl) svEl.innerText = singleVol;
                    }
                }
            });
        }
    };
}

// ================= 3. 群組與清單邏輯 =================
async function initApp() {
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/groups/${currentUser}`);
        userGroups = await res.json();
        const select = document.getElementById("groupSelect");
        select.innerHTML = userGroups.map(g => `<option value="${g.id}">${g.name}</option>`).join("");
        select.onchange = (e) => loadStocks(e.target.value);
        if (userGroups.length > 0) loadStocks(userGroups[0].id);
    } catch(e) { console.error("初始化失敗", e); }
}

async function loadStocks(groupId) {
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/stocks/${groupId}`);
        const stocks = await res.json();
        currentGroupSymbols = stocks.map(s => s.symbol);
        
        document.getElementById("stockList").innerHTML = stocks.map(s => `
            <div class="stock-row" data-id="${s.id}" onclick="openDetail('${s.symbol}', '${s.name}')">
                <div class="stock-info">
                    <span class="stock-name">${s.name}</span>
                    <span class="stock-symbol">${s.symbol}</span>
                </div>
                <div id="price-${s.symbol}" class="price">--</div>
                <div id="change-${s.symbol}" class="change">--</div>
                <div id="pct-${s.symbol}" class="change-pct">--</div>
                <div class="volume">
                    <span>單:<span id="svol-${s.symbol}">--</span></span>
                    <span>總:<span id="vol-${s.symbol}">--</span></span>
                </div>
                <div class="action-btns">
                    <span class="drag-handle" onclick="event.stopPropagation();">☰</span>
                    <button class="del-stock-btn" onclick="event.stopPropagation(); deleteStock('${s.symbol}')" title="刪除">✖</button>
                </div>
            </div>
        `).join("") || "<div style='padding:20px; text-align:center;'>清單無股票</div>";

        if(stockSortable) stockSortable.destroy();
        stockSortable = Sortable.create(document.getElementById('stockList'), {
            handle: '.drag-handle', animation: 150,
            onEnd: async () => {
                const items = Array.from(document.querySelectorAll('.stock-row')).map((el, i) => ({ id: el.dataset.id, sort_order: i }));
                // 🌟 修正：補上 ${API_BASE}
                await fetch(`${API_BASE}/api/stocks/reorder`, {
                    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items })
                });
            }
        });
    } catch(e) { console.error("載入股票失敗", e); }
}

async function moveGroup(direction) {
    const select = document.getElementById("groupSelect");
    const currentIndex = select.selectedIndex;
    if (currentIndex === -1) return;
    let newIndex = currentIndex + direction;
    if (newIndex < 0 || newIndex >= userGroups.length) return; 

    const temp = userGroups[currentIndex];
    userGroups[currentIndex] = userGroups[newIndex];
    userGroups[newIndex] = temp;

    const newOrder = userGroups.map((g, index) => ({ id: g.id, sort_order: index }));
    // 🌟 修正：補上 ${API_BASE}
    await fetch(`${API_BASE}/api/groups/reorder`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: newOrder })
    });
    
    const currentGroupId = select.value;
    await initApp();
    document.getElementById("groupSelect").value = currentGroupId;
}

async function addGroup() {
    const groupName = prompt("請輸入新清單名稱：");
    if(!groupName) return;
    // 🌟 修正：補上 ${API_BASE}
    await fetch(`${API_BASE}/api/groups/add`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: currentUser, group_name: groupName }) });
    initApp();
}

async function deleteGroup() {
    if(confirm("確定要刪除整個清單嗎？")) {
        // 🌟 修正：補上 ${API_BASE}
        await fetch(`${API_BASE}/api/groups/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(document.getElementById("groupSelect").value) }) });
        initApp();
    }
}

async function addStockPrompt() {
    const input = prompt("【新增標的】\n1. 直接輸入名稱或代號 (如 AAPL, 聯發科)\n2. 自訂中文格式：代號,中文名 (如 2330,台積電)");
    if (!input) return;
    const groupId = document.getElementById("groupSelect").value;
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/stocks/add_smart`, {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(groupId), query: input.trim() })
        });
        if (!res.ok) { const err = await res.json(); alert(err.error); }
    } catch (e) { alert("伺服器連線異常"); }
    loadStocks(groupId);
}

async function deleteStock(symbol) {
    if(!confirm(`確定移除 ${symbol}？`)) return;
    // 🌟 修正：補上 ${API_BASE}
    await fetch(`${API_BASE}/api/stocks/remove`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(document.getElementById("groupSelect").value), symbol: symbol }) });
    loadStocks(document.getElementById("groupSelect").value);
}

// ================= 4. 圖表操作邏輯 =================
function switchTab(tabName) {
    document.querySelectorAll('.nav-item').forEach(el => el.classList.remove('active'));
    document.querySelectorAll('.view-content').forEach(el => el.classList.remove('active'));
    document.getElementById(`tab-${tabName}`).classList.add('active');
    document.getElementById(`view-${tabName}`).classList.add('active');
    Object.values(charts).forEach(c => c.resize());
}

function closeDetail() { document.getElementById('detailModal').style.display = 'none'; }

async function openDetail(symbol, name) {
    activeSymbol = symbol;
    document.getElementById('modalTitle').innerText = `${name} (${symbol})`;
    document.getElementById('detailModal').style.display = 'flex';
    
    if(!charts.realtime) {
        charts.realtime = echarts.init(document.getElementById('chart-realtime'));
        charts.kline = echarts.init(document.getElementById('chart-kline'));
        charts.volume = echarts.init(document.getElementById('chart-volume'));
        charts.macd = echarts.init(document.getElementById('chart-macd'));
        charts.kdj = echarts.init(document.getElementById('chart-kdj'));
    }
    
    Object.values(charts).forEach(c => c.showLoading({text: '讀取中...', color: '#007aff', maskColor: 'rgba(0, 0, 0, 0.8)'}));
    changeInterval('1d'); 
    try {
        // 🌟 修正：補上 ${API_BASE}
        const realRes = await fetch(`${API_BASE}/api/chart/realtime/${symbol}`);
        if(realRes.ok) renderRealtimeChart(await realRes.json());
    } catch (e) { console.error("走勢載入失敗", e); charts.realtime.hideLoading(); }
}

async function changeInterval(interval) {
    document.querySelectorAll('.tf-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`btn-${interval}`).classList.add('active');
    ['kline', 'volume', 'macd', 'kdj'].forEach(id => charts[id].showLoading({text: '讀取歷史...', color: '#007aff', maskColor: 'rgba(0, 0, 0, 0.8)'}));
    try {
        // 🌟 修正：補上 ${API_BASE}
        const res = await fetch(`${API_BASE}/api/chart/technical/${activeSymbol}?interval=${interval}`);
        if(res.ok) renderTechnicalCharts(await res.json(), interval);
    } catch (e) { console.error("技術指標載入失敗", e); } 
    finally { ['kline', 'volume', 'macd', 'kdj'].forEach(id => charts[id].hideLoading()); }
}

function renderRealtimeChart(data) {
    charts.realtime.hideLoading();
    const lastPrice = data.prices[data.prices.length - 1];
    const isUp = lastPrice >= data.prev_close;
    const color = isUp ? '#ff3b30' : '#34c759'; 
    const areaColor = isUp ? 'rgba(255, 59, 48, 0.2)' : 'rgba(52, 199, 89, 0.2)';

    charts.realtime.setOption({
        backgroundColor: '#111', tooltip: { trigger: 'axis' }, grid: { left: '15%', right: '5%', top: '10%', bottom: '15%' },
        xAxis: { type: 'category', data: data.times, axisLine: { lineStyle: { color: '#888' } } },
        yAxis: { type: 'value', scale: true, splitLine: { lineStyle: { color: '#333' } }, min: 'dataMin' },
        series: [{ data: data.prices, type: 'line', smooth: true, itemStyle: { color: color }, areaStyle: { color: areaColor } }]
    });
}

function renderTechnicalCharts(data, interval) {
    const grid = { left: '15%', right: '5%', top: '15%', bottom: '15%' };
    const axis = { axisLine: { lineStyle: { color: '#888' } }, splitLine: { lineStyle: { color: '#333' } } };
    const label = interval === '1wk' ? '周K' : (interval === '1mo' ? '月K' : '日K');
    const dataZoomConfig = [{ type: 'inside', xAxisIndex: 0, filterMode: 'filter' }];

    charts.kline.setOption({
        backgroundColor: '#111', title: { text: label, textStyle: { color: '#aaa', fontSize: 12 } }, tooltip: { trigger: 'axis', axisPointer: { type: 'cross' } }, grid: grid,
        dataZoom: dataZoomConfig, xAxis: { type: 'category', data: data.dates, ...axis }, yAxis: { type: 'value', scale: true, ...axis },
        series: [
            { type: 'candlestick', data: data.kline, itemStyle: { color: '#ff3b30', color0: '#34c759', borderColor: '#ff3b30', borderColor0: '#34c759' } },
            { name: 'MA5', type: 'line', data: data.ma5, smooth: true, lineStyle: { width: 1, color: '#f6d365' }, symbol: 'none' },
            { name: 'MA20', type: 'line', data: data.ma20, smooth: true, lineStyle: { width: 1, color: '#ff9a9e' }, symbol: 'none' },
            { name: 'MA60', type: 'line', data: data.ma60, smooth: true, lineStyle: { width: 1, color: '#c2e9fb' }, symbol: 'none' }
        ]
    });

    charts.volume.setOption({
        backgroundColor: '#111', title: { text: '成交量', textStyle: { color: '#aaa', fontSize: 12 } }, tooltip: { trigger: 'axis' }, grid: grid,
        dataZoom: dataZoomConfig, xAxis: { type: 'category', data: data.dates, ...axis }, yAxis: { type: 'value', ...axis },
        series: [{ type: 'bar', data: data.volume, itemStyle: { color: '#555' } }]
    });

    charts.macd.setOption({
        backgroundColor: '#111', title: { text: 'MACD', textStyle: { color: '#aaa', fontSize: 12 } }, tooltip: { trigger: 'axis' }, grid: grid,
        dataZoom: dataZoomConfig, xAxis: { type: 'category', data: data.dates, ...axis }, yAxis: { type: 'value', ...axis },
        series: [
            { name: 'DIF', type: 'line', data: data.dif, lineStyle: { width: 1, color: '#f6d365' }, symbol: 'none' },
            { name: 'DEA', type: 'line', data: data.dea, lineStyle: { width: 1, color: '#a1c4fd' }, symbol: 'none' },
            { name: 'MACD', type: 'bar', data: data.macd, itemStyle: { color: p => p.value > 0 ? '#ff3b30' : '#34c759' } }
        ]
    });

    charts.kdj.setOption({
        backgroundColor: '#111', title: { text: 'KDJ', textStyle: { color: '#aaa', fontSize: 12 } }, tooltip: { trigger: 'axis' }, grid: grid,
        dataZoom: dataZoomConfig, xAxis: { type: 'category', data: data.dates, ...axis }, yAxis: { type: 'value', ...axis },
        series: [
            { name: 'K', type: 'line', data: data.k, lineStyle: { width: 1, color: '#f6d365' }, symbol: 'none' },
            { name: 'D', type: 'line', data: data.d, lineStyle: { width: 1, color: '#a1c4fd' }, symbol: 'none' },
            { name: 'J', type: 'line', data: data.j, lineStyle: { width: 1, color: '#ff9a9e' }, symbol: 'none' }
        ]
    });
    echarts.connect([charts.kline, charts.volume, charts.macd, charts.kdj]);
}
