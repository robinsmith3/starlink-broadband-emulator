'use strict';
'require view';
'require poll';
'require rpc';
'require ui';

var PRESETS = [
	[ 'best', _('best — clear sky, off-peak') ],
	[ 'normal', _('normal — typical evening') ],
	[ 'worst', _('worst — partial obstruction, busy cell') ],
	[ 'mobile', _('mobile — weak signal, congested cell') ],
	[ 'harsh', _('harsh — severe congestion, video stalls') ]
];

var callStatus = rpc.declare({
	object: 'starlink-emu',
	method: 'status',
	expect: { '': {} }
});

var callStart = rpc.declare({
	object: 'starlink-emu',
	method: 'start',
	params: [ 'preset', 'timeout' ],
	expect: { '': {} }
});

var callStop = rpc.declare({
	object: 'starlink-emu',
	method: 'stop',
	expect: { '': {} }
});

function dash(value) {
	return (value == null || value === '') ? '—' : String(value);
}

function notifyError(message) {
	ui.addNotification(null, E('p', {}, message || _('Request failed')), 'error');
}

function setText(id, value) {
	var node = document.getElementById(id);
	if (node)
		node.textContent = dash(value);
}

function setPre(id, value) {
	var node = document.getElementById(id);
	if (node)
		node.textContent = (value == null || value === '') ? '—' : String(value);
}

function updateControls(running) {
	var startBtn = document.getElementById('starlink-emu-start');
	var stopBtn = document.getElementById('starlink-emu-stop');
	var preset = document.getElementById('starlink-emu-preset');
	var timeout = document.getElementById('starlink-emu-timeout');

	if (startBtn)
		startBtn.disabled = !!running;
	if (stopBtn)
		stopBtn.disabled = !running;
	if (preset)
		preset.disabled = !!running;
	if (timeout)
		timeout.disabled = !!running;
}

function applyStatus(data) {
	data = data || {};

	var running = !!data.running;
	var stateLabel = running ? _('Active') : _('Idle');
	var remaining = running ? (data.remaining || (data.unlimited ? _('unlimited (until stop or reboot)') : '—')) : '—';

	setText('starlink-emu-state', stateLabel);
	setText('starlink-emu-preset-active', running ? (data.preset_desc ? (data.preset + ' (' + data.preset_desc + ')') : data.preset) : '—');
	setText('starlink-emu-remaining', remaining);
	setText('starlink-emu-elapsed', running ? data.elapsed : '—');
	setText('starlink-emu-shaping', data.shaping);
	setText('starlink-emu-devices', (data.up_dev || data.down_dev) ? ((data.up_dev || '—') + ' / ' + (data.down_dev || '—')) : '—');
	setPre('starlink-emu-qdisc-up', data.qdisc_up);
	setPre('starlink-emu-qdisc-down', data.qdisc_down);
	setPre('starlink-emu-status-text', data.status_text);

	var stateNode = document.getElementById('starlink-emu-state');
	if (stateNode)
		stateNode.className = running ? 'label notice' : 'label';

	updateControls(running);
}

function pollStatus() {
	return L.resolveDefault(callStatus(), {}).then(function(data) {
		if (data && data.ok === false) {
			notifyError(data.error || _('Unable to read emulator status'));
			return;
		}
		applyStatus(data);
	}).catch(function(err) {
		notifyError(err && err.message ? err.message : _('Unable to read emulator status'));
	});
}

function currentPreset() {
	var node = document.getElementById('starlink-emu-preset');
	return node ? node.value : 'normal';
}

function currentTimeout() {
	var node = document.getElementById('starlink-emu-timeout');
	return node ? String(node.value || '').trim() : '';
}

function validTimeout(value) {
	if (value === '')
		return true;
	if (!/^[1-9][0-9]*$/.test(value))
		return false;
	var n = parseInt(value, 10);
	return n >= 1 && n <= 1209600;
}

return view.extend({
	load: function() {
		return L.resolveDefault(callStatus(), {});
	},

	render: function(data) {
		data = data || {};

		var running = !!data.running;
		var presetSelect = E('select', {
			'id': 'starlink-emu-preset',
			'class': 'cbi-input-select'
		}, PRESETS.map(function(entry) {
			return E('option', { 'value': entry[0] }, [ entry[1] ]);
		}));
		presetSelect.value = 'normal';
		if (running)
			presetSelect.disabled = true;

		var timeoutInput = E('input', {
			'id': 'starlink-emu-timeout',
			'class': 'cbi-input-text',
			'type': 'text',
			'inputmode': 'numeric',
			'placeholder': _('optional; empty keeps CLI default (until stop or reboot)'),
			'maxlength': 7
		});
		if (running)
			timeoutInput.disabled = true;

		var viewNode = E('div', { 'class': 'cbi-map' }, [
			E('h2', {}, [ _('Starlink Emulator') ]),
			E('div', { 'class': 'cbi-map-descr' }, [
				_('Shape WAN traffic with the starlink-emu presets. LAN-to-LAN and LAN-to-router traffic stay unshaped. Stop restores the previous WAN qdiscs; a reboot also clears the emulator.')
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ _('Live status') ]),
				E('table', { 'class': 'table' }, [
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left', 'width': '33%' }, [ _('State') ]),
						E('td', { 'class': 'td left' }, [ E('span', { 'id': 'starlink-emu-state', 'class': running ? 'label notice' : 'label' }, [ running ? _('Active') : _('Idle') ]) ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, [ _('Active preset') ]),
						E('td', { 'class': 'td left', 'id': 'starlink-emu-preset-active' }, [ running ? dash(data.preset_desc ? (data.preset + ' (' + data.preset_desc + ')') : data.preset) : '—' ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, [ _('Remaining auto-off timer') ]),
						E('td', { 'class': 'td left', 'id': 'starlink-emu-remaining' }, [ running ? dash(data.remaining || (data.unlimited ? _('unlimited (until stop or reboot)') : '')) : '—' ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, [ _('Elapsed') ]),
						E('td', { 'class': 'td left', 'id': 'starlink-emu-elapsed' }, [ running ? dash(data.elapsed) : '—' ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, [ _('WAN devices (upload / download IFB)') ]),
						E('td', { 'class': 'td left', 'id': 'starlink-emu-devices' }, [ (data.up_dev || data.down_dev) ? ((data.up_dev || '—') + ' / ' + (data.down_dev || '—')) : '—' ])
					]),
					E('tr', { 'class': 'tr' }, [
						E('td', { 'class': 'td left' }, [ _('Shaping status') ]),
						E('td', { 'class': 'td left', 'id': 'starlink-emu-shaping' }, [ dash(data.shaping) ])
					])
				]),
				E('h4', {}, [ _('WAN upload qdisc') ]),
				E('pre', { 'id': 'starlink-emu-qdisc-up', 'style': 'white-space: pre-wrap' }, [ dash(data.qdisc_up) ]),
				E('h4', {}, [ _('WAN download IFB qdisc') ]),
				E('pre', { 'id': 'starlink-emu-qdisc-down', 'style': 'white-space: pre-wrap' }, [ dash(data.qdisc_down) ]),
				E('h4', {}, [ _('starlink-emu status') ]),
				E('pre', { 'id': 'starlink-emu-status-text', 'style': 'white-space: pre-wrap' }, [ dash(data.status_text) ])
			]),

			E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, [ _('Controls') ]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'starlink-emu-preset' }, [ _('Preset') ]),
					E('div', { 'class': 'cbi-value-field' }, [
						presetSelect,
						E('div', { 'class': 'cbi-value-description' }, [
							_('Same presets as starlink-emu start: best, normal, worst, mobile, harsh.')
						])
					])
				]),
				E('div', { 'class': 'cbi-value' }, [
					E('label', { 'class': 'cbi-value-title', 'for': 'starlink-emu-timeout' }, [ _('Auto-off timeout (seconds)') ]),
					E('div', { 'class': 'cbi-value-field' }, [
						timeoutInput,
						E('div', { 'class': 'cbi-value-description' }, [
							_('Optional. Leave empty to match the CLI default and run until Stop or reboot. A positive integer starts the same auto-off timer as starlink-emu start <preset> <seconds>. Maximum 1209600 seconds (14 days).')
						])
					])
				]),
				E('div', { 'class': 'cbi-page-actions' }, [
					E('button', {
						'id': 'starlink-emu-start',
						'class': 'btn cbi-button cbi-button-apply',
						'disabled': running ? 'disabled' : null,
						'click': ui.createHandlerFn(this, 'handleStart')
					}, [ _('Start') ]),
					' ',
					E('button', {
						'id': 'starlink-emu-stop',
						'class': 'btn cbi-button cbi-button-reset',
						'disabled': running ? null : 'disabled',
						'click': ui.createHandlerFn(this, 'handleStop')
					}, [ _('Stop') ])
				])
			])
		]);

		poll.add(pollStatus, 3);

		return viewNode;
	},

	handleStart: function() {
		var preset = currentPreset();
		var timeout = currentTimeout();

		if ([ 'best', 'normal', 'worst', 'mobile', 'harsh' ].indexOf(preset) === -1) {
			notifyError(_('Select a valid preset: best, normal, worst, mobile, or harsh.'));
			return;
		}

		if (!validTimeout(timeout)) {
			notifyError(_('Timeout must be empty or a positive integer number of seconds (1–1209600).'));
			return;
		}

		ui.showModal(_('Starting Starlink emulator'), [
			E('p', { 'class': 'spinning' }, [ _('Applying WAN shaping…') ])
		]);

		return callStart(preset, timeout).then(function(res) {
			ui.hideModal();
			if (!res || res.ok === false) {
				notifyError((res && res.error) || _('Failed to start the emulator'));
				return pollStatus();
			}
			ui.addNotification(null, E('p', {}, res.message || _('Starlink emulator started')), 'info');
			return pollStatus();
		}).catch(function(err) {
			ui.hideModal();
			notifyError(err && err.message ? err.message : _('Failed to start the emulator'));
			return pollStatus();
		});
	},

	handleStop: function() {
		ui.showModal(_('Stopping Starlink emulator'), [
			E('p', { 'class': 'spinning' }, [ _('Restoring WAN shaping…') ])
		]);

		return callStop().then(function(res) {
			ui.hideModal();
			if (!res || res.ok === false) {
				notifyError((res && res.error) || _('Failed to stop the emulator'));
				return pollStatus();
			}
			ui.addNotification(null, E('p', {}, res.message || _('Starlink emulator stopped')), 'info');
			return pollStatus();
		}).catch(function(err) {
			ui.hideModal();
			notifyError(err && err.message ? err.message : _('Failed to stop the emulator'));
			return pollStatus();
		});
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
