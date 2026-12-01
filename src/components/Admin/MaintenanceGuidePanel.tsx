import React from 'react';
import {
  IconBookOpen,
  IconCloud,
  IconInfo,
  IconPhoto,
  IconShieldCheck,
  IconUsers,
} from './AdminIcons';

interface ColumnSpec {
  col: string;
  header: string;
  required: string;
  example: string;
  description: string;
}

const COLUMN_SPECS: readonly ColumnSpec[] = [
  {
    col: 'A',
    header: 'id',
    required: '必填',
    example: 'P149',
    description: '全族唯一流水號（不可重複，不可更改既有成員編號）。P000 為系統預留先祖根節點。',
  },
  {
    col: 'B',
    header: '姓名',
    required: '必填',
    example: '潘㨗明',
    description: '純中文姓名（完整支援異體字與長姓名）。切勿在姓名後方加上「(歿)」。',
  },
  {
    col: 'C',
    header: '原名或別名',
    required: '選填',
    example: 'Paqerilas vencilj',
    description: '族語羅馬拼音或家族慣稱別名，會以雙語副標呈現於族譜卡片與展示頁。',
  },
  {
    col: 'D',
    header: '世代',
    required: '必填',
    example: '4',
    description: '純數字：0 為系統先祖根節點，1–4 為現行四代（新生代可填 5 或更高）。',
  },
  {
    col: 'E',
    header: '所屬支系',
    required: '必填',
    example: '潘進財支系',
    description: '對應族譜頂部篩選支系名稱（共六大支系，亦支援未來擴充新支系）。',
  },
  {
    col: 'F',
    header: '父母id',
    required: '選填',
    example: 'P021;P022',
    description: '雙親以半形分號「;」隔開；單親填單一編號（如 P126）；嫁娶配偶或獨立支系留空。',
  },
  {
    col: 'G',
    header: '配偶id',
    required: '選填',
    example: 'P022',
    description: '須夫妻雙向互填！若有多段婚姻紀錄，同樣以半形分號「;」隔開。',
  },
  {
    col: 'H',
    header: '已歿',
    required: '選填',
    example: '是',
    description: '已故成員填入「是」，在世成員請留空。系統會自動加上典雅追思標記。',
  },
  {
    col: 'I',
    header: '性別',
    required: '選填',
    example: '男 或 女',
    description: '填「男」、「女」或留空。',
  },
  {
    col: 'J',
    header: '出生年',
    required: '選填',
    example: '1985',
    description: '西元四碼年份（未知可留空）。',
  },
  {
    col: 'K',
    header: '照片檔名',
    required: '選填',
    example: 'P021.jpg',
    description: '對應網站 public/assets/photos/ 內的英數檔名，無照片留空即可。',
  },
  {
    col: 'L',
    header: '生平簡介',
    required: '選填',
    example: '簡短家族故事…',
    description: '顯示於成員詳情抽屜與「家族聚會動態展示頁」輪播介紹。',
  },
  {
    col: 'M',
    header: '備註',
    required: '選填',
    example: '獨立支系說明',
    description: '供維護者記錄補充說明或待查事項。',
  },
];

export const MaintenanceGuidePanel: React.FC = () => {
  return (
    <div className="admin-guide-layout">
      {/* Intro Banner */}
      <section className="admin-panel-card" aria-labelledby="guide-intro-heading">
        <div className="admin-panel-header">
          <div>
            <h2 id="guide-intro-heading" className="admin-section-title">
              潘家家族祖譜 — 親戚日常更新教學
            </h2>
            <p className="admin-section-subtitle">
              本網站採「Google Sheets 試算表維護＋純靜態網頁讀取」架構。親戚不需懂程式碼，只要依照以下步驟更新試算表，全族手機與聚會大螢幕就會自動同步。
            </p>
          </div>
          <span className="admin-badge admin-badge--info">
            <IconBookOpen size={15} />
            <span>免寫碼維護</span>
          </span>
        </div>

        <ol className="admin-steps-grid">
          <li className="admin-step-card">
            <span className="admin-step-num tabular-nums">步驟 01</span>
            <h3 className="admin-step-title">用「新增／勘誤小幫手」填表</h3>
            <p className="admin-step-desc">
              切換至第一個分頁，選擇父母、配偶與支系，系統會自動產生正確流水號（例如 P149）與世代。
            </p>
          </li>
          <li className="admin-step-card">
            <span className="admin-step-num tabular-nums">步驟 02</span>
            <h3 className="admin-step-title">一鍵複製試算表列</h3>
            <p className="admin-step-desc">
              確認右側族譜卡片預覽無誤後，點擊「複製試算表列（Tab 分隔）」按鈕。
            </p>
          </li>
          <li className="admin-step-card">
            <span className="admin-step-num tabular-nums">步驟 03</span>
            <h3 className="admin-step-title">貼回 Google Sheets</h3>
            <p className="admin-step-desc">
              打開家族試算表，點選最下方空白列的 A 欄（勘誤則點原成員列的 A 欄），按 Ctrl+V / Cmd+V 即可對齊貼上 13 欄。
            </p>
          </li>
          <li className="admin-step-card">
            <span className="admin-step-num tabular-nums">步驟 04</span>
            <h3 className="admin-step-title">回來做一次資料健檢</h3>
            <p className="admin-step-desc">
              約等待 1–3 分鐘讓試算表更新發布後，點「資料健檢與永續備份」重新同步，確認 0 錯誤與 0 警告。
            </p>
          </li>
        </ol>
      </section>

      {/* 13-Column Reference Table */}
      <section className="admin-panel-card" aria-labelledby="guide-columns-heading">
        <div className="admin-panel-header admin-panel-header--compact">
          <div>
            <h2 id="guide-columns-heading" className="admin-section-title">
              一、試算表 13 欄位完整對照表
            </h2>
            <p className="admin-section-subtitle">
              第一列（表頭列）的欄位名稱與順序為系統契約，請勿更名、刪除或任意調換順序。
            </p>
          </div>
        </div>

        <div className="admin-table-scroll" role="region" aria-label="13 欄位標準表頭對照表" tabIndex={0}>
          <table className="admin-table">
            <thead>
              <tr>
                <th scope="col">欄</th>
                <th scope="col">表頭名稱</th>
                <th scope="col">填寫</th>
                <th scope="col">範例</th>
                <th scope="col">填寫規則與用途說明</th>
              </tr>
            </thead>
            <tbody>
              {COLUMN_SPECS.map((spec) => (
                <tr key={spec.header}>
                  <td className="admin-table-col tabular-nums">{spec.col}</td>
                  <td>
                    <code className="admin-code admin-code--strong">{spec.header}</code>
                  </td>
                  <td>
                    <span
                      className={`admin-badge ${
                        spec.required === '必填' ? 'admin-badge--info' : 'admin-badge--neutral'
                      }`}
                    >
                      {spec.required}
                    </span>
                  </td>
                  <td>
                    <code className="admin-code">{spec.example}</code>
                  </td>
                  <td>{spec.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Kinship Rules */}
      <section className="admin-panel-card" aria-labelledby="guide-rules-heading">
        <div className="admin-panel-header admin-panel-header--compact">
          <h2 id="guide-rules-heading" className="admin-section-title">
            二、雙親分號、單親、雙向配偶與獨立支系規則
          </h2>
          <IconUsers size={22} className="admin-section-icon" />
        </div>

        <div className="admin-rules-grid">
          <article className="admin-rule-card">
            <h3 className="admin-rule-title">雙親填法：半形分號「;」</h3>
            <p className="admin-rule-text">
              同時填寫父親與母親編號時，請務必使用<strong>英文半形分號</strong>隔開，例如{' '}
              <code className="admin-code">P001;P002</code> 或{' '}
              <code className="admin-code">P021;P022</code>。請避免使用全形分號「；」、頓號「、」或逗號「,」。
            </p>
          </article>

          <article className="admin-rule-card">
            <h3 className="admin-rule-title">單親填法：僅填單一編號</h3>
            <p className="admin-rule-text">
              若僅紀錄其中一位父母（如 <code className="admin-code">P126</code> 潘姸心之子女{' '}
              <code className="admin-code">P127</code>、<code className="admin-code">P128</code>
              ），只需在「父母id」欄填入單一編號，系統會自動建立單親家庭單元，不會報錯。
            </p>
          </article>

          <article className="admin-rule-card">
            <h3 className="admin-rule-title">雙向配偶互填：夫妻兩列同步</h3>
            <p className="admin-rule-text">
              配偶關係須雙向互填，例如 <code className="admin-code">P021</code> 張啓源的配偶欄填{' '}
              <code className="admin-code">P022</code>，同時 <code className="admin-code">P022</code>{' '}
              洪筱筠的配偶欄也須填 <code className="admin-code">P021</code>。漏填其中一邊時，健檢報告會即時提醒。
            </p>
          </article>

          <article className="admin-rule-card">
            <h3 className="admin-rule-title">獨立支系與系統先祖 P000</h3>
            <p className="admin-rule-text">
              <code className="admin-code">P000</code> 負責串聯潘家第一代五位手足（進財、春花、春菊、春桃、春蓮），隨時可將「潘家先祖（待補姓名）」改為真實姓名。而{' '}
              <code className="admin-code">黃榮造（P134）／陳美女（P135）</code> 之「父母id」留空，系統即自動將其視為獨立支系根樹展示。
            </p>
          </article>
        </div>
      </section>

      {/* Photo & Publish Guide */}
      <div className="admin-two-col-grid">
        <section className="admin-panel-card" aria-labelledby="guide-photo-heading">
          <div className="admin-panel-header admin-panel-header--compact">
            <h2 id="guide-photo-heading" className="admin-section-title">
              三、照片命名與上傳規範
            </h2>
            <IconPhoto size={22} className="admin-section-icon" />
          </div>

          <ul className="admin-bullet-list">
            <li>
              <strong>統一以成員編號命名：</strong>例如成員 <code className="admin-code">P021</code>{' '}
              對應 <code className="admin-code">P021.jpg</code>，全英數、勿含中文或空白，避免不同作業系統網址編碼異常。
            </li>
            <li>
              <strong>建議裁切尺寸：</strong>正方形（1:1）或人像直式（4:5），建議解析度{' '}
              <code className="admin-code">600×600px</code> 至 <code className="admin-code">1200×1200px</code>
              ，臉部置於畫面中央上方三分之一處，投影放大最清晰。
            </li>
            <li>
              <strong>檔案格式與大小：</strong>建議使用 JPG 或 WebP，單張壓縮在{' '}
              <code className="admin-code">500 KB</code> 以內，兼顧手機載入速度與大螢幕畫質。
            </li>
            <li>
              <strong>放置位置：</strong>將照片檔上傳至專案目錄{' '}
              <code className="admin-code">public/assets/photos/</code>，並在 Google Sheets 的{' '}
              <code className="admin-code">照片檔名</code> 欄填入相同檔名即可顯示。
            </li>
          </ul>
        </section>

        <section className="admin-panel-card" aria-labelledby="guide-publish-heading">
          <div className="admin-panel-header admin-panel-header--compact">
            <h2 id="guide-publish-heading" className="admin-section-title">
              四、Google Sheets 發布 CSV 與永續備份
            </h2>
            <IconCloud size={22} className="admin-section-icon" />
          </div>

          <ol className="admin-numbered-list">
            <li>
              開啟 Google Sheets，點選左上角「<strong>檔案 → 共用 → 發布到網路</strong>」。
            </li>
            <li>
              第一個下拉選單選擇「<strong>家族成員清單</strong>」工作表，第二個下拉選單務必改選「
              <strong>逗號分隔值 (.csv)</strong>」。
            </li>
            <li>
              按下「發布」並複製產生的公開 CSV 網址，設定至網站環境變數{' '}
              <code className="admin-code">VITE_GOOGLE_SHEET_CSV_URL</code>。
            </li>
            <li>
              <strong>斷網保護與百年備份：</strong>若聚會場地沒有網路或 Google 服務逾時（超過 4 秒），網站會自動切換為內建離線備份檔正常投影；建議每次大型更新後，都在「資料健檢與永續備份」分頁下載 JSON 與 CSV 留存。
            </li>
          </ol>

          <div className="admin-callout admin-callout--info admin-callout--compact">
            <IconInfo size={18} className="admin-callout-icon" />
            <p className="admin-callout-text">
              完整技術與 GitHub Pages 部署手冊請參閱專案內的 <code className="admin-code">docs/MAINTENANCE.md</code>。
            </p>
          </div>
        </section>
      </div>

      {/* Stewardship pledge footer */}
      <div className="admin-callout admin-callout--success">
        <IconShieldCheck size={20} className="admin-callout-icon" />
        <div className="admin-callout-body">
          <h3 className="admin-callout-title">永續保存提醒</h3>
          <p className="admin-callout-text">
            本網站不鎖定任何付費資料庫。只要保留標準 13 欄位 CSV 或永續 JSON 備份檔，未來數十年皆可無損匯入任何新一代家譜工具或重新部署。
          </p>
        </div>
      </div>
    </div>
  );
};
