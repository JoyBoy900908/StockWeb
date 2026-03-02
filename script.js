const username = prompt("請輸入登入帳號 (預設為 joyboy)：", "joyboy");
if (!username) { alert("未輸入帳號！請重新整理。"); }

let currentUser = "";
let isLoginMode = true;
let userGroups = [];
let currentGroupSymbols = [];
let charts = {}; 
let activeSymbol = "";
let stockSortable = null;
let ws = null; // 宣告在全域，登入後才連線

// ================= 🌟 帳號管理邏輯 =================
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
        const res = await fetch("http://localhost:8000/api/login", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: p })
        });
        if(res.ok) {
            currentUser = u;
            document.getElementById('login-screen').style.display = 'none';
            document.getElementById('main-app').style.display = 'block';
            startApp();
        } else { const err = await res.json(); alert(err.error); }
    } catch(e) { alert("無法連線到伺服器"); }
}

async function handleRegister() {
    const u = document.getElementById('auth-user').value;
    const p = document.getElementById('auth-pass').value;
    if(!u || !p) return alert("請輸入帳號密碼");
    try {
        const res = await fetch("http://localhost:8000/api/register", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: u, password: p })
        });
        const data = await res.json();
        alert(data.message);
        if(res.ok) toggleAuthMode();
    } catch(e) { alert("連線錯誤"); }
}

async function openSettings() {
    const oldUser = prompt("【修改帳號密碼】\n請先輸入「原帳號」：", currentUser);
    if(!oldUser) return;
    const oldPass = prompt("請輸入「原密碼」進行驗證：");
    if(!oldPass) return;
    const newUser = prompt("請輸入「新帳號」：", oldUser);
    if(!newUser) return;
    const newPass = prompt("請輸入「新密碼」：");
    if(!newPass) return;

    try {
        const res = await fetch("http://localhost:8000/api/user/update", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ old_username: oldUser, old_password: oldPass, new_username: newUser, new_password: newPass })
        });
        const data = await res.json();
        alert(data.message || data.error);
        if(res.ok) location.reload();
    } catch(e) { alert("連線錯誤"); }
}

// ================= 主程式啟動 =================
function startApp() {
    initApp();
    
    // 🌟 登入成功後才建立 WebSocket 連線
    ws = new WebSocket(`ws://${location.host}/ws/${currentUser}`);
    ws.onmessage = function(event) {
        const response = JSON.parse(event.data);
        if (response.type === "quotes") {
            const allQuotes = response.data;
            currentGroupSymbols.forEach(symbol => {
                if (allQuotes[symbol] && allQuotes[symbol].price !== 0) {
                    const currentPrice = allQuotes[symbol].price;
                    const prevClose = allQuotes[symbol].prev_close; 
                    
                    const change = (currentPrice - prevClose).toFixed(2);
                    const changePct = prevClose !== 0 ? ((change / prevClose) * 100).toFixed(2) : 0;
                    
                    let colorClass = "flat", arrow = "";
                    if (currentPrice > prevClose) { colorClass = "up"; arrow = "▲"; }
                    else if (currentPrice < prevClose) { colorClass = "down"; arrow = "▼"; }
                    
                    const priceEl = document.getElementById(`price-${symbol}`);
                    const changeEl = document.getElementById(`change-${symbol}`);
                    const pctEl = document.getElementById(`pct-${symbol}`);
                    if(priceEl) {
                        priceEl.className = `price ${colorClass}`; priceEl.innerText = currentPrice;
                        changeEl.className = `change ${colorClass}`; changeEl.innerText = `${arrow} ${Math.abs(change)}`;
                        pctEl.className = `change-pct ${colorClass}`; pctEl.innerText = `${changePct > 0 ? '+' : ''}${changePct}%`;
                    }
                }
            });
        }
    };
}

async function initApp() {
    try {
        const res = await fetch(`http://localhost:8000/api/groups/${username}`);
        userGroups = await res.json();
        const select = document.getElementById("groupSelect");
        select.innerHTML = ""; 
        if (userGroups.length === 0) return document.getElementById("stockList").innerHTML = "<div style='text-align:center; padding:20px'>無群組，請先新增清單</div>";

        userGroups.forEach(g => {
            const opt = document.createElement("option"); opt.value = g.id; opt.textContent = g.name; select.appendChild(opt);
        });
        select.onchange = (e) => loadStocks(e.target.value);
        loadStocks(userGroups[0].id);
    } catch (error) { console.error("撈取群組失敗:", error); }
}

// 🌟 清單上下移動邏輯
async function moveGroup(direction) {
    const select = document.getElementById("groupSelect");
    const currentIndex = select.selectedIndex;
    if (currentIndex === -1) return;

    let newIndex = currentIndex + direction;
    if (newIndex < 0 || newIndex >= userGroups.length) return; // 到頂或到底了

    // 交換排序順序
    const temp = userGroups[currentIndex];
    userGroups[currentIndex] = userGroups[newIndex];
    userGroups[newIndex] = temp;

    const newOrder = userGroups.map((g, index) => ({ id: g.id, sort_order: index }));
    await fetch("http://localhost:8000/api/groups/reorder", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: newOrder })
    });
    
    // 重新載入，並維持選中原本的群組
    const currentGroupId = select.value;
    await initApp();
    document.getElementById("groupSelect").value = currentGroupId;
}

async function addGroup() {
    const groupName = prompt("請輸入新清單名稱：");
    if(!groupName) return;
    await fetch("http://localhost:8000/api/groups/add", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: username, group_name: groupName }) });
    initApp();
}

async function deleteGroup() {
    if(confirm("確定要刪除整個清單嗎？")) {
        await fetch("http://localhost:8000/api/groups/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(document.getElementById("groupSelect").value) }) });
        initApp();
    }
}

async function loadStocks(groupId) {
    try {
        const res = await fetch(`http://localhost:8000/api/stocks/${groupId}`);
        const stocks = await res.json(); 
        currentGroupSymbols = stocks.map(s => s.symbol);
        
        let html = "";
        stocks.forEach(stock => {
            // 🌟 加入 data-id 供排序使用，並新增拖曳把手 (☰)
            html += `
                <div class="stock-row" data-id="${stock.id}" onclick="openDetail('${stock.symbol}', '${stock.name}')">
                    <div class="stock-info">
                        <span class="stock-name" id="name-${stock.symbol}">${stock.name}</span>
                        <span class="stock-symbol">${stock.symbol}</span>
                    </div>
                    <div class="price" id="price-${stock.symbol}">--</div>
                    <div class="change" id="change-${stock.symbol}">--</div>
                    <div class="change-pct" id="pct-${stock.symbol}">--</div>
                    <div class="volume"><span>單:--</span><span>總:--</span></div>
                    <div class="action-btns">
                        <span class="drag-handle" onclick="event.stopPropagation();" title="按住拖曳排序">☰</span>
                        <button class="del-stock-btn" onclick="event.stopPropagation(); deleteStock('${stock.symbol}')" title="刪除">✖</button>
                    </div>
                </div>
            `;
        });
        document.getElementById("stockList").innerHTML = html || "<div style='padding:20px; text-align:center;'>目前清單無股票</div>";

        // 🌟 啟動 SortableJS 拖曳排序功能
        if(stockSortable) stockSortable.destroy();
        stockSortable = Sortable.create(document.getElementById('stockList'), {
            handle: '.drag-handle',
            animation: 150,
            onEnd: async function () {
                const rows = document.querySelectorAll('.stock-row');
                const newOrder = Array.from(rows).map((row, index) => ({ id: parseInt(row.dataset.id), sort_order: index }));
                await fetch("http://localhost:8000/api/stocks/reorder", {
                    method: "POST", headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ items: newOrder })
                });
            }
        });

    } catch (error) { console.error("撈取股票失敗:", error); }
}

async function addStockPrompt() {
    const input = prompt("【新增標的】\n1. 智慧搜尋：直接輸入名稱或代號 (如 AAPL, 聯發科)\n2. 自訂中文：代號,中文名 (如 2330,台積電)");
    if (!input) return;
    const groupId = document.getElementById("groupSelect").value;
    try {
        const res = await fetch("http://localhost:8000/api/stocks/add_smart", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(groupId), query: input.trim() })
        });
        if (!res.ok) { const err = await res.json(); alert(err.error); }
    } catch (e) { alert("伺服器連線異常"); }
    loadStocks(groupId);
}

async function deleteStock(symbol) {
    if(!confirm(`確定移除 ${symbol}？`)) return;
    await fetch("http://localhost:8000/api/stocks/remove", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ group_id: parseInt(document.getElementById("groupSelect").value), symbol: symbol }) });
    loadStocks(document.getElementById("groupSelect").value);
}

// 🌟 WebSocket 漲跌幅算法更新 (依據昨收 prev_close)
const ws = new WebSocket(`ws://${location.host}/ws/${username}`);
ws.onmessage = function(event) {
    const response = JSON.parse(event.data);
    if (response.type === "quotes") {
        const allQuotes = response.data;
        currentGroupSymbols.forEach(symbol => {
            if (allQuotes[symbol] && allQuotes[symbol].price !== 0) {
                const currentPrice = allQuotes[symbol].price;
                const prevClose = allQuotes[symbol].prev_close; // 取得後端傳來的昨收價
                
                const change = (currentPrice - prevClose).toFixed(2);
                const changePct = prevClose !== 0 ? ((change / prevClose) * 100).toFixed(2) : 0;
                
                let colorClass = "flat", arrow = "";
                if (currentPrice > prevClose) { colorClass = "up"; arrow = "▲"; }
                else if (currentPrice < prevClose) { colorClass = "down"; arrow = "▼"; }
                
                const priceEl = document.getElementById(`price-${symbol}`);
                const changeEl = document.getElementById(`change-${symbol}`);
                const pctEl = document.getElementById(`pct-${symbol}`);
                if(priceEl) {
                    priceEl.className = `price ${colorClass}`; priceEl.innerText = currentPrice;
                    changeEl.className = `change ${colorClass}`; changeEl.innerText = `${arrow} ${Math.abs(change)}`;
                    pctEl.className = `change-pct ${colorClass}`; pctEl.innerText = `${changePct > 0 ? '+' : ''}${changePct}%`;
                }
            }
        });
    }
};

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
        const realRes = await fetch(`http://localhost:8000/api/chart/realtime/${symbol}`);
        if(realRes.ok) renderRealtimeChart(await realRes.json());
    } catch (e) { console.error("即時走勢載入失敗", e); charts.realtime.hideLoading(); }
}

async function changeInterval(interval) {
    document.querySelectorAll('.tf-btn').forEach(btn => btn.classList.remove('active'));
    document.getElementById(`btn-${interval}`).classList.add('active');
    ['kline', 'volume', 'macd', 'kdj'].forEach(id => charts[id].showLoading({text: '讀取歷史資料庫...', color: '#007aff', maskColor: 'rgba(0, 0, 0, 0.8)'}));
    try {
        const res = await fetch(`http://localhost:8000/api/chart/technical/${activeSymbol}?interval=${interval}`);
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
    const label = interval === '1wk' ? '周K線' : (interval === '1mo' ? '月K線' : '日K線');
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
        series: [
            { type: 'bar', data: data.volume, itemStyle: { color: '#555' } },
            { name: 'VOL5', type: 'line', data: data.vol5, smooth: true, lineStyle: { width: 1, color: '#f6d365' }, symbol: 'none' }
        ]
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

initApp();