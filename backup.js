// Giữ nguyên JSON tại nhánh ứng dụng để có thể nhập lại đúng nhánh Firebase.
function bindBackup({ databaseURL, root, keys, authorize, pending = () => false, local }) {
  const byId = id => document.getElementById(id);
  const result = byId('backupResult');
  const file = byId('backupFile');
  const cloud = byId('btnBackup');
  const verify = byId('btnVerifyBackup');
  const browser = byId('btnLocalBackup');
  const groups = [
    [keys.reports, 'báo cáo'], [keys.advances, 'biên lai'],
    [keys.invoices, 'hóa đơn'], [keys.lostCases, 'hồ sơ mất phiếu'],
    [keys.refunds, 'dòng trả tạm ứng'], [keys.users, 'tài khoản']
  ];
  let last = null;

  function message(text, error = false) {
    result.textContent = text;
    result.classList.toggle('error', error);
  }

  function describe(data) {
    if (!data || !Array.isArray(data[keys.users]) || !data[keys.users].length ||
        !data[keys.settings] || typeof data[keys.settings] !== 'object' ||
        groups.some(([key]) => data[key] != null && !Array.isArray(data[key]))) {
      throw new Error('Dữ liệu trống, thiếu tài khoản, cấu hình hoặc không đúng định dạng. Hãy kiểm tra trước khi cập nhật.');
    }
    const summary = groups.map(([key, label]) => (data[key]?.length || 0) + ' ' + label).join(', ');
    const images = (data[keys.lostCases] || []).reduce((n, item) => n + (item?.images?.length || 0), 0);
    return summary + ', ' + images + ' ảnh.';
  }

  async function readCloud() {
    if (!databaseURL) throw new Error('Thiếu cấu hình Firebase.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 60000);
    try {
      const url = databaseURL.replace(/\/$/, '') + '/' + root + '.json';
      const response = await fetch(url, { method: 'GET', cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error();
      return await response.text();
    } catch {
      throw new Error('Chưa tải được bản sao Firebase. Hãy kiểm tra kết nối và quyền đọc.');
    } finally {
      clearTimeout(timer);
    }
  }

  async function busy(action) {
    const controls = [cloud, verify, browser].filter(Boolean);
    controls.forEach(button => button.disabled = true);
    try {
      await action();
    } catch (error) {
      message(error instanceof SyntaxError ? 'Dữ liệu JSON bị lỗi hoặc tệp tải chưa đầy đủ.' : error.message, true);
    } finally {
      controls.forEach(button => button.disabled = false);
    }
  }

  async function download(fromBrowser) {
    const denied = 'Cần đăng nhập bằng tài khoản quản trị viên đang hoạt động.';
    if (!authorize()) throw new Error(denied);
    const wait = 'Máy này còn dữ liệu chưa đồng bộ. Hãy chờ hoặc tải bản riêng trên máy trước.';
    if (!fromBrowser && pending()) throw new Error(wait);
    message('Đang chuẩn bị bản sao…');
    const raw = fromBrowser ? JSON.stringify(local()) : await readCloud();
    const data = JSON.parse(raw);
    if (!authorize(data)) throw new Error(denied);
    if (!fromBrowser && pending()) throw new Error(wait);
    const summary = describe(data);
    const source = fromBrowser ? 'trinh-duyet' : 'firebase';
    const name = 'tam-ung-' + source + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '.json';
    const blob = new Blob([raw], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    try {
      link.click();
      last = { blob, name };
      message('Đã yêu cầu tải ' + name + '. ' + summary + ' Chọn “Kiểm tra tệp” để đối chiếu bản vừa tải.');
    } finally {
      link.remove();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    }
  }

  cloud.addEventListener('click', () => busy(() => download(false)));
  if (browser) browser.addEventListener('click', () => busy(() => download(true)));
  verify.addEventListener('click', () => file.click());
  file.addEventListener('change', () => busy(async () => {
    const selected = file.files[0];
    file.value = '';
    if (!selected) return;
    const reference = last;
    message('Đang kiểm tra tệp trên máy…');
    const raw = await selected.text();
    const summary = describe(JSON.parse(raw));
    if (!reference) {
      message('Tệp đúng cấu trúc. Chưa đối chiếu với Firebase. ' + summary);
    } else if (selected.size !== reference.blob.size || raw !== await reference.blob.text()) {
      message('Tệp khác với bản vừa tạo. Hãy chọn đúng ' + reference.name + '.', true);
    } else {
      message('Tệp khớp với bản vừa tạo ' + reference.name + '. ' + summary);
    }
  }));
  return () => {
    last = null;
    message('');
  };
}
