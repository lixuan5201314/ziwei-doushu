'use client';

import { useEffect, useId, useMemo, useState, type RefObject } from 'react';
import type { BirthInfo } from '@/lib/ziwei/types';
import { SHICHEN } from '@/lib/ziwei/constants';
import { PROVINCES } from '@/lib/ziwei/cities';
import { formToBirthInfo, getBirthTime } from '@/lib/ziwei/share';
import { formatTrueSolarClock, isValidGregorianDate } from '@/lib/ziwei/true-solar-time';
import styles from './BirthForm.module.css';

export interface BirthFormState {
  name: string;
  year: string;
  month: string;
  day: string;
  clockHour: string;
  clockMinute: string;
  unknownTime: boolean;
  useTrueSolarTime: boolean;
  province: string;
  city: string;
  longitude: number;
  gender: 'male' | 'female';
}

interface BirthFormProps {
  onSubmit: (info: BirthInfo, form: BirthFormState) => void;
  loading?: boolean;
  initialData?: Partial<BirthFormState>;
  onFormSave?: (data: BirthFormState) => void;
  hideSubmit?: boolean;
  title?: string;
  formRef?: RefObject<HTMLFormElement>;
  headingRef?: RefObject<HTMLHeadingElement>;
}

const SHICHEN_NAMES = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

export default function BirthForm({ onSubmit, loading = false, initialData, onFormSave, hideSubmit, title = '填写排盘资料', headingRef, formRef }: BirthFormProps) {
  const formId = useId();
  const currentYear = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear();
  const lastYear = Math.min(2100, Math.max(currentYear, Number(initialData?.year) || 0));
  const [form, setForm] = useState<BirthFormState>({
    name: initialData?.name ?? '',
    year: initialData?.year ?? '',
    month: initialData?.month ?? '',
    day: initialData?.day ?? '',
    clockHour: initialData?.clockHour ?? '8',
    clockMinute: initialData?.clockMinute ?? '0',
    unknownTime: initialData?.unknownTime ?? false,
    useTrueSolarTime: Boolean(initialData?.useTrueSolarTime && initialData.city && !initialData.unknownTime),
    province: initialData?.province ?? '',
    city: initialData?.city ?? '',
    longitude: initialData?.longitude ?? 120,
    gender: initialData?.gender ?? 'male',
  });
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);

  useEffect(() => {
    onFormSave?.({ ...form });
  }, [form, onFormSave]);

  const cityList = useMemo(() => PROVINCES.find((province) => province.name === form.province)?.cities ?? [], [form.province]);
  const time = getBirthTime(form);
  const branch = time.branch;
  const shichenInfo = SHICHEN[branch];
  const y = Number(form.year);
  const m = Number(form.month);
  const d = Number(form.day);
  const errors = {
    year: !form.year ? '请选择出生年份' : y < 1900 || y > lastYear ? `年份范围为 1900 至 ${lastYear}` : '',
    month: !form.month ? '请选择月份' : '',
    day: !form.day ? '请选择日期' : form.year && form.month && !isValidGregorianDate(y, m, d) ? `${m} 月没有 ${d} 日` : '',
  };
  const hasError = Object.values(errors).some(Boolean);
  const dateReady = Boolean(form.year && form.month && form.day && !hasError);
  const timeReady = form.unknownTime || Boolean(form.clockHour && form.clockMinute);
  const summary = dateReady && timeReady
    ? [`${y} 年 ${m} 月 ${d} 日`, form.city || form.province, form.unknownTime ? '时辰不详' : `${SHICHEN_NAMES[branch]}时`, form.gender === 'male' ? '男' : '女'].filter(Boolean).join(' / ')
    : '';

  const update = <K extends keyof BirthFormState>(key: K, value: BirthFormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const showError = (field: keyof typeof errors) => Boolean((touched[field] || submitAttempted) && errors[field]);

  const handleProvince = (name: string) => {
    const province = PROVINCES.find((item) => item.name === name);
    const firstCity = province?.cities[0];
    setForm((current) => ({ ...current, province: name, city: firstCity?.name ?? '', longitude: firstCity?.longitude ?? 120, useTrueSolarTime: !!firstCity && current.useTrueSolarTime }));
  };

  const handleCity = (name: string) => {
    const city = cityList.find((item) => item.name === name);
    setForm((current) => ({ ...current, city: name, longitude: city?.longitude ?? 120, useTrueSolarTime: !!city && current.useTrueSolarTime }));
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;
    setSubmitAttempted(true);
    setTouched({ year: true, month: true, day: true });
    const firstError = Object.entries(errors).find(([, message]) => message);
    if (firstError) {
      const control = event.currentTarget.elements.namedItem(firstError[0]);
      if (control instanceof HTMLSelectElement) control.focus();
      return;
    }
    onSubmit(formToBirthInfo(form), form);
  };

  return (
    <form ref={formRef} className={styles.form} onSubmit={handleSubmit} aria-labelledby={formId} noValidate>
      <div className={styles.formHeader}>
        <div><p className={styles.kicker}>出生信息</p><h2 id={formId} ref={headingRef} tabIndex={-1}>{title}</h2></div>
        <p><span>必填</span> 日期、时间、性别</p>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}><span>01</span><div><h3>基本信息</h3><p>姓名仅用于区分命盘，可不填写。</p></div></div>
        <label className={styles.field}><span>姓名 <small>选填</small></span><input maxLength={50} value={form.name} onChange={(event) => update('name', event.target.value)} placeholder="请输入姓名" /></label>
        <fieldset className={styles.fieldset}>
          <legend>性别</legend>
          <div className={styles.segmented}>
            <button type="button" aria-pressed={form.gender === 'male'} onClick={() => update('gender', 'male')}>男</button>
            <button type="button" aria-pressed={form.gender === 'female'} onClick={() => update('gender', 'female')}>女</button>
          </div>
        </fieldset>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}><span>02</span><div><h3>出生日期</h3><p>使用公历日期。</p></div></div>
        <div className={styles.threeColumns}>
          <label className={styles.field}><span>年份</span><select name="year" required aria-describedby={showError('year') ? formId + '-year' : undefined} value={form.year} aria-invalid={showError('year')} onChange={(event) => { update('year', event.target.value); setTouched((current) => ({ ...current, year: true })); }}><option value="">选择年份</option>{Array.from({ length: lastYear - 1900 + 1 }, (_, index) => lastYear - index).map((year) => <option key={year} value={year}>{year} 年</option>)}</select>{showError('year') && <small id={formId + '-year'} className={styles.error}>{errors.year}</small>}</label>
          <label className={styles.field}><span>月份</span><select name="month" required aria-describedby={showError('month') ? formId + '-month' : undefined} value={form.month} aria-invalid={showError('month')} onChange={(event) => { update('month', event.target.value); setTouched((current) => ({ ...current, month: true })); }}><option value="">选择月份</option>{Array.from({ length: 12 }, (_, index) => index + 1).map((month) => <option key={month} value={month}>{month} 月</option>)}</select>{showError('month') && <small id={formId + '-month'} className={styles.error}>{errors.month}</small>}</label>
          <label className={styles.field}><span>日期</span><select name="day" required aria-describedby={showError('day') ? formId + '-day' : undefined} value={form.day} aria-invalid={showError('day')} onChange={(event) => { update('day', event.target.value); setTouched((current) => ({ ...current, day: true })); }}><option value="">选择日期</option>{Array.from({ length: 31 }, (_, index) => index + 1).map((day) => <option key={day} value={day}>{day} 日</option>)}</select>{showError('day') && <small id={formId + '-day'} className={styles.error}>{errors.day}</small>}</label>
        </div>
      </div>

      <div className={styles.section}>
        <div className={styles.sectionTitle}><span>03</span><div><h3>出生时间与地点</h3><p>默认按当时钟表时间排盘，也可选择真太阳时校正。</p></div></div>
        <div className={styles.twoColumns}>
          <label className={styles.field}><span>省份或直辖市 <small>选填</small></span><select value={form.province} onChange={(event) => handleProvince(event.target.value)}><option value="">选择地区</option>{PROVINCES.map((province) => <option key={province.name} value={province.name}>{province.name}</option>)}</select></label>
          <label className={styles.field}><span>城市 <small>选填</small></span><select value={form.city} disabled={!form.province} onChange={(event) => handleCity(event.target.value)}><option value="">{form.province ? '选择城市' : '请先选择地区'}</option>{cityList.map((city) => <option key={city.name} value={city.name}>{city.name}</option>)}</select></label>
        </div>
        {form.city && <p className={styles.meta}>{form.city} / 经度 {form.longitude.toFixed(1)}°E</p>}
        <div className={`${styles.timePanel} ${form.unknownTime ? styles.disabled : ''}`}>
          <div className={styles.twoColumns}>
            <label className={styles.field}><span>小时</span><select disabled={form.unknownTime} value={form.clockHour} onChange={(event) => update('clockHour', event.target.value)}>{Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, '0')} 时</option>)}</select></label>
            <label className={styles.field}><span>分钟</span><select disabled={form.unknownTime} value={form.clockMinute} onChange={(event) => update('clockMinute', event.target.value)}>{Array.from({ length: 60 }, (_, minute) => <option key={minute} value={minute}>{String(minute).padStart(2, '0')} 分</option>)}</select></label>
          </div>
          <p className={styles.result}>
            {form.unknownTime ? '按子时起盘' : time.corrected && !dateReady ? '填写有效日期后显示真太阳时' : <>
              {time.corrected ? `真太阳时 ${formatTrueSolarClock(time, true)}` : '钟表时间结果'}
              {' '}<strong>{SHICHEN_NAMES[branch]}时</strong><span>{shichenInfo ? ` ${shichenInfo.range}` : ''}</span>
            </>}
          </p>
        </div>
        <label className={styles.checkbox}><input type="checkbox" checked={form.unknownTime} onChange={(event) => { const unknownTime = event.target.checked; setForm((current) => ({ ...current, unknownTime, useTrueSolarTime: !unknownTime && current.useTrueSolarTime })); }} /><span>出生时间不详，以子时起盘</span></label>
        <label className={styles.checkbox}><input type="checkbox" checked={form.useTrueSolarTime} disabled={form.unknownTime || !form.city} onChange={(event) => update('useTrueSolarTime', event.target.checked)} /><span>采用真太阳时校正（可选）</span></label>
        <p className={styles.methodNote}>{form.city ? '不同流派的排盘口径有差异。临近时辰边界时，可分别排盘对照。' : '选择出生城市后，可按北京时间进行真太阳时校正。'}</p>
      </div>

      <div className={styles.formFooter}>
        <div className={styles.summary}><span>当前信息</span><p>{summary || '完成日期与时间后显示摘要'}</p></div>
        {!hideSubmit && <button className={styles.submit} type="submit" disabled={loading}>{loading ? <><span className={styles.spinner} />正在起盘</> : '生成命盘'}</button>}
      </div>
    </form>
  );
}
