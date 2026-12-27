import data from '../../data/yearly-2026.json';
import { renderYearlyCard } from '../../lib/yearly-og';
import { siteName } from '../../lib/meta';
import { summarizeYear, yearlyCardTopics, type YearlyData } from '../../lib/yearly';

const { held } = summarizeYear(data as YearlyData);

export const GET = () =>
  renderYearlyCard({
    title: `${data.year}年の振り返り`,
    dateline: `全${held.length}回`,
    footer: siteName,
    topics: yearlyCardTopics(held),
  });
