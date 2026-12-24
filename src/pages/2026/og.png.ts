import data from '../../data/yearly-2026.json';
import { renderCard } from '../../lib/og';
import { siteName } from '../../lib/meta';
import { monthDay, summarizeYear, type YearlyData } from '../../lib/yearly';

const { first, last } = summarizeYear(data as YearlyData);

export const GET = () =>
  renderCard({
    title: `${data.year}年の振り返り`,
    dateline: `${monthDay(first.date)} 第${first.session}回 – ${monthDay(last.date)} 第${last.session}回`,
    footer: siteName,
  });
