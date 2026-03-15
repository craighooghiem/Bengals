/* ============================================
   BENGALS MISSION CONTROL - App Logic
   Fetches from ESPN public API endpoints
   ============================================ */

const TEAM_ID = '4'; // Cincinnati Bengals ESPN ID
const ESPN_BASE = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl';

// ---- Utility ----
function $(sel) { return document.querySelector(sel); }
function $$(sel) { return document.querySelectorAll(sel); }

function formatDate(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatDateTime(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleDateString('en-US', {
        weekday: 'short', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit'
    });
}

function formatTime(dateStr) {
    const d = new Date(dateStr);
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

// ---- Live Clock ----
function updateClock() {
    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', {
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    });
    const dateStr = now.toLocaleDateString('en-US', {
        year: 'numeric', month: '2-digit', day: '2-digit'
    });
    $('#liveClock').textContent = `${dateStr} ${timeStr}`;
}
setInterval(updateClock, 1000);
updateClock();

// ---- API Fetching ----
async function fetchJSON(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    return resp.json();
}

// ---- Team Scoreboard / Schedule ----
async function fetchTeamData() {
    const [scoreboard, teamInfo] = await Promise.all([
        fetchJSON(`${ESPN_BASE}/teams/${TEAM_ID}/schedule`),
        fetchJSON(`${ESPN_BASE}/teams/${TEAM_ID}`)
    ]);
    return { scoreboard, teamInfo };
}

// ---- Populate Record ----
function populateRecord(teamInfo) {
    const team = teamInfo.team;
    const record = team.record?.items?.[0];
    if (record) {
        const stats = record.stats;
        const wins = stats?.find(s => s.name === 'wins')?.value || 0;
        const losses = stats?.find(s => s.name === 'losses')?.value || 0;
        const ties = stats?.find(s => s.name === 'ties')?.value || 0;
        const winPct = stats?.find(s => s.name === 'winPercent')?.value || 0;
        const divWins = stats?.find(s => s.name === 'divisionWins')?.value;
        const divLosses = stats?.find(s => s.name === 'divisionLosses')?.value;

        $('#wins').textContent = wins;
        $('#losses').textContent = ties > 0 ? `${losses}-${ties}` : losses;
        $('#winPct').textContent = (winPct * 100).toFixed(1) + '%';
        $('#winPctFill').style.width = (winPct * 100) + '%';

        if (divWins !== undefined) {
            $('#divisionStanding').textContent = `AFC NORTH: ${divWins}-${divLosses} DIV`;
        }
    }

    // Try overall record string
    const summaryRecord = team.record?.items?.[0]?.summary;
    if (summaryRecord && !$('#wins').textContent.match(/\d/)) {
        const parts = summaryRecord.split('-');
        if (parts.length >= 2) {
            $('#wins').textContent = parts[0];
            $('#losses').textContent = parts.slice(1).join('-');
        }
    }
}

// ---- Populate Schedule / Games ----
function populateGames(schedule) {
    const events = schedule.events || [];
    const now = new Date();

    const pastGames = [];
    const futureGames = [];

    events.forEach(event => {
        const gameDate = new Date(event.date);
        const comp = event.competitions?.[0];
        if (!comp) return;

        const homeTeam = comp.competitors?.find(c => c.homeAway === 'home');
        const awayTeam = comp.competitors?.find(c => c.homeAway === 'away');
        const isBengalsHome = homeTeam?.team?.id === TEAM_ID;
        const bengalsTeam = isBengalsHome ? homeTeam : awayTeam;
        const opponent = isBengalsHome ? awayTeam : homeTeam;

        const gameInfo = {
            date: event.date,
            week: event.week?.text || '',
            opponent: opponent?.team?.displayName || opponent?.team?.shortDisplayName || 'TBD',
            opponentAbbr: opponent?.team?.abbreviation || '???',
            opponentLogo: opponent?.team?.logos?.[0]?.href || '',
            venue: comp.venue?.fullName || '',
            isHome: isBengalsHome,
            bengalsScore: bengalsTeam?.score?.displayValue,
            opponentScore: opponent?.score?.displayValue,
            result: bengalsTeam?.winner,
            status: comp.status?.type?.name || event.status?.type?.name || 'STATUS_SCHEDULED',
            statusDetail: comp.status?.type?.shortDetail || ''
        };

        if (gameInfo.status === 'STATUS_FINAL' || gameInfo.status === 'STATUS_FINAL_OVERTIME') {
            pastGames.push(gameInfo);
        } else {
            futureGames.push(gameInfo);
        }
    });

    // Recent results
    renderRecentGames(pastGames.slice(-8));

    // Last game
    if (pastGames.length > 0) {
        renderLastGame(pastGames[pastGames.length - 1]);
    }

    // Upcoming games
    renderUpcomingGames(futureGames.slice(0, 8));

    // Next game
    if (futureGames.length > 0) {
        renderNextGame(futureGames[0]);
    }

    // Season progress
    const totalGames = events.length || 17;
    const completedGames = pastGames.length;
    const pct = Math.round((completedGames / totalGames) * 100);
    $('#seasonProgress').style.width = pct + '%';
    $('#seasonProgressVal').textContent = `${completedGames}/${totalGames} GAMES (${pct}%)`;

    // Playoff / division / SB probabilities (estimated from record)
    const wins = pastGames.filter(g => g.result === true).length;
    const losses = pastGames.filter(g => g.result === false).length;
    const totalPlayed = wins + losses;
    if (totalPlayed > 0) {
        const wpct = wins / totalPlayed;
        const playoffPct = Math.min(99, Math.max(1, Math.round(wpct * wpct * 100)));
        const divPct = Math.min(99, Math.max(1, Math.round(wpct * wpct * 70)));
        const sbPct = Math.min(50, Math.max(1, Math.round(wpct * wpct * 20)));

        animateProgress('#playoffProb', playoffPct);
        $('#playoffProbVal').textContent = playoffPct + '%';
        animateProgress('#divisionProb', divPct);
        $('#divisionProbVal').textContent = divPct + '%';
        animateProgress('#sbProb', sbPct);
        $('#sbProbVal').textContent = sbPct + '%';
    }
}

function animateProgress(selector, pct) {
    setTimeout(() => {
        $(selector).style.width = pct + '%';
    }, 300);
}

function renderLastGame(game) {
    const resultEl = $('#lastGameResult');
    if (game.result === true) {
        resultEl.textContent = 'VICTORY';
        resultEl.className = 'game-result win';
    } else if (game.result === false) {
        resultEl.textContent = 'DEFEAT';
        resultEl.className = 'game-result loss';
    } else {
        resultEl.textContent = 'TIE';
        resultEl.className = 'game-result tie';
    }

    const isHome = game.isHome;
    const bengalsScore = game.bengalsScore || '-';
    const oppScore = game.opponentScore || '-';

    if (isHome) {
        $('#lastAwayName').textContent = game.opponentAbbr;
        $('#lastAwayLogo').src = game.opponentLogo;
        $('#lastAwayLogo').alt = game.opponentAbbr;
        $('#lastAwayScore').textContent = oppScore;
        $('#lastHomeName').textContent = 'CIN';
        $('#lastHomeLogo').src = 'https://a.espncdn.com/i/teamlogos/nfl/500/cin.png';
        $('#lastHomeLogo').alt = 'CIN';
        $('#lastHomeScore').textContent = bengalsScore;
    } else {
        $('#lastAwayName').textContent = 'CIN';
        $('#lastAwayLogo').src = 'https://a.espncdn.com/i/teamlogos/nfl/500/cin.png';
        $('#lastAwayLogo').alt = 'CIN';
        $('#lastAwayScore').textContent = bengalsScore;
        $('#lastHomeName').textContent = game.opponentAbbr;
        $('#lastHomeLogo').src = game.opponentLogo;
        $('#lastHomeLogo').alt = game.opponentAbbr;
        $('#lastHomeScore').textContent = oppScore;
    }

    $('#lastGameDetails').textContent = `${game.week} • ${game.venue} • ${formatDate(game.date)}`;
}

function renderNextGame(game) {
    const prefix = game.isHome ? 'vs' : '@';
    $('#nextOpponent').textContent = `${prefix} ${game.opponent}`;
    $('#nextOpponentLogo').src = game.opponentLogo;
    $('#nextOpponentLogo').alt = game.opponentAbbr;
    $('#nextGameDate').textContent = formatDateTime(game.date);
    $('#nextGameVenue').textContent = game.venue;

    // Countdown
    startCountdown(new Date(game.date));
}

let countdownInterval;
function startCountdown(targetDate) {
    if (countdownInterval) clearInterval(countdownInterval);

    function update() {
        const now = new Date();
        const diff = targetDate - now;
        if (diff <= 0) {
            $('#countdown').textContent = 'GAME TIME!';
            $('#countdown').style.color = '#00cc66';
            clearInterval(countdownInterval);
            return;
        }
        const days = Math.floor(diff / 86400000);
        const hours = Math.floor((diff % 86400000) / 3600000);
        const mins = Math.floor((diff % 3600000) / 60000);
        const secs = Math.floor((diff % 60000) / 1000);
        $('#countdown').textContent =
            `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
    }
    update();
    countdownInterval = setInterval(update, 1000);
}

function renderRecentGames(games) {
    const container = $('#recentGames');
    if (games.length === 0) {
        container.innerHTML = '<div class="loading-indicator">No recent games</div>';
        return;
    }
    container.innerHTML = games.reverse().map(g => {
        const isWin = g.result === true;
        const cls = isWin ? 'win' : 'loss';
        const resultLetter = isWin ? 'W' : 'L';
        const prefix = g.isHome ? 'vs' : '@';
        return `
            <div class="schedule-item ${cls}">
                <span class="schedule-week">${g.week}</span>
                <span class="schedule-opponent">${prefix} ${g.opponentAbbr}</span>
                <span class="schedule-score">${g.bengalsScore}-${g.opponentScore}</span>
                <span class="schedule-result ${resultLetter.toLowerCase()}">${resultLetter}</span>
            </div>
        `;
    }).join('');
}

function renderUpcomingGames(games) {
    const container = $('#upcomingGames');
    if (games.length === 0) {
        container.innerHTML = '<div class="loading-indicator">No upcoming games</div>';
        return;
    }
    container.innerHTML = games.map(g => {
        const prefix = g.isHome ? 'vs' : '@';
        return `
            <div class="schedule-item upcoming-item">
                <span class="schedule-week">${g.week}</span>
                <span class="schedule-opponent">${prefix} ${g.opponent}</span>
                <span class="schedule-date">${formatDate(g.date)}</span>
            </div>
        `;
    }).join('');
}

// ---- Roster / Key Players ----
async function fetchRoster() {
    const data = await fetchJSON(`${ESPN_BASE}/teams/${TEAM_ID}/roster`);
    return data;
}

function populateRoster(rosterData) {
    const container = $('#rosterGrid');
    const athletes = [];

    // Flatten all position groups
    (rosterData.athletes || []).forEach(group => {
        (group.items || []).forEach(player => {
            athletes.push({
                name: player.displayName || player.fullName || 'Unknown',
                position: player.position?.abbreviation || '?',
                number: player.jersey || '-',
                headshot: player.headshot?.href || '',
                experience: player.experience?.years || 0,
                status: player.status?.type || 'active'
            });
        });
    });

    // Show key players: prioritize QB, WR, RB, TE, DE, DT, LB, CB, S, K
    const priorityPositions = ['QB', 'WR', 'RB', 'TE', 'DE', 'DT', 'LB', 'CB', 'S', 'K'];
    const keyPlayers = [];
    const seenPositions = {};

    // Pick top players per position
    priorityPositions.forEach(pos => {
        const posPlayers = athletes.filter(a => a.position === pos && a.status === 'active');
        const count = (pos === 'WR' || pos === 'LB' || pos === 'CB') ? 3 : (pos === 'RB' || pos === 'TE' || pos === 'DE' || pos === 'DT' || pos === 'S') ? 2 : 1;
        posPlayers.slice(0, count).forEach(p => keyPlayers.push(p));
    });

    const displayPlayers = keyPlayers.length > 0 ? keyPlayers.slice(0, 18) : athletes.slice(0, 18);

    if (displayPlayers.length === 0) {
        container.innerHTML = '<div class="loading-indicator">No roster data</div>';
        return;
    }

    container.innerHTML = displayPlayers.map(p => `
        <div class="player-card">
            ${p.headshot
                ? `<img class="player-headshot" src="${p.headshot}" alt="${p.name}" loading="lazy">`
                : `<div class="player-headshot" style="display:flex;align-items:center;justify-content:center;font-size:16px;color:#FB4F14;">#${p.number}</div>`
            }
            <div class="player-info">
                <div class="player-name">${p.name}</div>
                <div class="player-position">${p.position} #${p.number}</div>
            </div>
        </div>
    `).join('');
}

// ---- Team Stats ----
async function fetchStats() {
    const data = await fetchJSON(`${ESPN_BASE}/teams/${TEAM_ID}/statistics`);
    return data;
}

function populateStats(statsData) {
    const container = $('#statsGrid');
    const results = statsData.results || statsData;

    // Try to extract team statistics
    const statCategories = results.splits?.categories || results.statistics?.splits?.categories || [];

    const statMap = {};
    statCategories.forEach(cat => {
        (cat.stats || []).forEach(st => {
            statMap[st.name] = {
                value: st.displayValue || st.value,
                rank: st.rankDisplayValue || '',
                label: st.displayName || st.name
            };
        });
    });

    const displayStats = [
        { key: 'totalPointsPerGame', fallback: 'totalPoints', label: 'PTS/GAME' },
        { key: 'netPassingYardsPerGame', fallback: 'netPassingYards', label: 'PASS YDS/G' },
        { key: 'rushingYardsPerGame', fallback: 'rushingYards', label: 'RUSH YDS/G' },
        { key: 'totalYardsPerGame', fallback: 'totalYards', label: 'TOTAL YDS/G' },
        { key: 'interceptions', fallback: 'interceptions', label: 'INTs' },
        { key: 'sacks', fallback: 'sacks', label: 'SACKS' },
        { key: 'fumblesRecovered', fallback: 'fumblesRecovered', label: 'FUM REC' },
        { key: 'thirdDownConvPct', fallback: 'thirdDownConvPct', label: '3RD DOWN %' }
    ];

    const html = displayStats.map(ds => {
        const stat = statMap[ds.key] || statMap[ds.fallback];
        if (!stat) {
            return `
                <div class="stat-item">
                    <div class="stat-label">${ds.label}</div>
                    <div class="stat-value">-</div>
                </div>
            `;
        }
        return `
            <div class="stat-item">
                <div class="stat-label">${ds.label}</div>
                <div class="stat-value">${stat.value}</div>
                ${stat.rank ? `<div class="stat-rank">${stat.rank}</div>` : ''}
                <div class="stat-bar"><div class="stat-bar-fill" style="width: ${Math.min(100, Math.max(10, parseFloat(stat.value) || 50))}%"></div></div>
            </div>
        `;
    }).join('');

    container.innerHTML = html || '<div class="loading-indicator">No stats available</div>';
}

// ---- Standings ----
async function fetchStandings() {
    const data = await fetchJSON(`${ESPN_BASE}/standings?group=4`); // group 4 = AFC North
    return data;
}

function populateStandings(standingsData) {
    const body = $('#standingsBody');
    const entries = [];

    // Parse standings entries
    (standingsData.children || []).forEach(division => {
        // Look for AFC North
        if (division.name && division.name.includes('North') && division.abbreviation?.includes('N')) {
            (division.standings?.entries || []).forEach(entry => {
                const team = entry.team;
                const stats = {};
                (entry.stats || []).forEach(s => {
                    stats[s.name || s.abbreviation] = s.displayValue || s.value;
                });
                entries.push({
                    name: team?.displayName || team?.shortDisplayName || 'Unknown',
                    abbr: team?.abbreviation || '???',
                    logo: team?.logos?.[0]?.href || '',
                    id: team?.id,
                    wins: stats.wins || stats.W || '0',
                    losses: stats.losses || stats.L || '0',
                    pct: stats.winPercent || stats.PCT || '.000',
                    pf: stats.pointsFor || stats.PF || '0',
                    pa: stats.pointsAgainst || stats.PA || '0'
                });
            });
        }
    });

    // If we couldn't parse AFC North specifically, try all children
    if (entries.length === 0) {
        (standingsData.children || []).forEach(conf => {
            (conf.children || []).forEach(division => {
                const isAFCNorth = (division.name || '').includes('North') &&
                    ((conf.name || '').includes('American') || (conf.abbreviation || '').includes('AFC'));
                if (isAFCNorth) {
                    (division.standings?.entries || []).forEach(entry => {
                        const team = entry.team;
                        const stats = {};
                        (entry.stats || []).forEach(s => {
                            stats[s.name || s.abbreviation] = s.displayValue || s.value;
                        });
                        entries.push({
                            name: team?.displayName || team?.shortDisplayName || 'Unknown',
                            abbr: team?.abbreviation || '???',
                            logo: team?.logos?.[0]?.href || '',
                            id: team?.id,
                            wins: stats.wins || '0',
                            losses: stats.losses || '0',
                            pct: stats.winPercent || '.000',
                            pf: stats.pointsFor || '0',
                            pa: stats.pointsAgainst || '0'
                        });
                    });
                }
            });
        });
    }

    if (entries.length === 0) {
        body.innerHTML = '<tr><td colspan="6" class="loading-indicator">No standings data</td></tr>';
        return;
    }

    body.innerHTML = entries.map(e => {
        const isBengals = e.abbr === 'CIN' || e.id === TEAM_ID;
        return `
            <tr class="${isBengals ? 'bengals-row' : ''}">
                <td>
                    <div class="standings-team-cell">
                        <img class="standings-team-logo" src="${e.logo}" alt="${e.abbr}" loading="lazy">
                        ${e.abbr}
                    </div>
                </td>
                <td>${e.wins}</td>
                <td>${e.losses}</td>
                <td>${e.pct}</td>
                <td>${e.pf}</td>
                <td>${e.pa}</td>
            </tr>
        `;
    }).join('');
}

// ---- News ----
async function fetchNews() {
    const data = await fetchJSON(`${ESPN_BASE}/news?team=${TEAM_ID}`);
    return data;
}

function populateNews(newsData) {
    const container = $('#newsFeed');
    const articles = newsData.articles || [];

    if (articles.length === 0) {
        container.innerHTML = '<div class="loading-indicator">No news available</div>';
        return;
    }

    container.innerHTML = articles.slice(0, 8).map(article => {
        const published = article.published ? formatDate(article.published) : '';
        const link = article.links?.web?.href || '#';
        return `
            <div class="news-item">
                <a href="${link}" target="_blank" rel="noopener noreferrer">
                    <div class="news-headline">${article.headline || 'Untitled'}</div>
                    <div class="news-meta">${published} ${article.source ? '• ' + article.source : ''}</div>
                </a>
            </div>
        `;
    }).join('');
}

// ---- Main Init ----
async function initDashboard() {
    const btn = $('#refreshBtn');
    btn.classList.add('spinning');
    $('#systemStatus').textContent = 'FETCHING DATA...';

    try {
        // Fetch all data in parallel
        const [teamResult, rosterResult, statsResult, standingsResult, newsResult] = await Promise.allSettled([
            fetchTeamData(),
            fetchRoster(),
            fetchStats(),
            fetchStandings(),
            fetchNews()
        ]);

        // Team data (record + schedule)
        if (teamResult.status === 'fulfilled') {
            const { scoreboard, teamInfo } = teamResult.value;
            populateRecord(teamInfo);
            populateGames(scoreboard);
        } else {
            console.error('Team data error:', teamResult.reason);
        }

        // Roster
        if (rosterResult.status === 'fulfilled') {
            populateRoster(rosterResult.value);
        } else {
            console.error('Roster error:', rosterResult.reason);
            $('#rosterGrid').innerHTML = '<div class="loading-indicator">Roster unavailable</div>';
        }

        // Stats
        if (statsResult.status === 'fulfilled') {
            populateStats(statsResult.value);
        } else {
            console.error('Stats error:', statsResult.reason);
            $('#statsGrid').innerHTML = '<div class="loading-indicator">Stats unavailable</div>';
        }

        // Standings
        if (standingsResult.status === 'fulfilled') {
            populateStandings(standingsResult.value);
        } else {
            console.error('Standings error:', standingsResult.reason);
        }

        // News
        if (newsResult.status === 'fulfilled') {
            populateNews(newsResult.value);
        } else {
            console.error('News error:', newsResult.reason);
            $('#newsFeed').innerHTML = '<div class="loading-indicator">News unavailable</div>';
        }

        $('#systemStatus').textContent = 'SYSTEMS ONLINE';
        $('#lastUpdated').textContent = `Last Updated: ${new Date().toLocaleTimeString()}`;

    } catch (err) {
        console.error('Dashboard init error:', err);
        $('#systemStatus').textContent = 'DATA ERROR';
    } finally {
        btn.classList.remove('spinning');
    }
}

// Refresh button
$('#refreshBtn').addEventListener('click', initDashboard);

// Auto-refresh every 5 minutes
setInterval(initDashboard, 5 * 60 * 1000);

// Boot
initDashboard();
