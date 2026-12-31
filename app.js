window.addEventListener('load', function () {
    'use strict';

    // Best score shared with the game page (same localStorage key).
    var bestEl = document.getElementById('bestMenu');
    try {
        var best = parseInt(window.localStorage.getItem('einmaleins_best'), 10);
        bestEl.textContent = isNaN(best) ? '0' : String(best);
    } catch (e) {
        bestEl.textContent = '0';
    }

    // data-table 1..10 selects a single table, 0 means all tables.
    // The game page reads the mode from the URL parameter "data".
    var buttons = document.querySelectorAll('.table-btn');
    for (var i = 0; i < buttons.length; i++) {
        (function (btn) {
            btn.addEventListener('click', function () {
                var table = parseInt(btn.getAttribute('data-table'), 10);
                var mode = (table >= 1 && table <= 10) ? table : 0;
                window.location.href = 'einmaleins.html?data=' + mode;
            });
        })(buttons[i]);
    }
});
