import data from '../../data/yearly-2026.json';
import { renderYearlyCard } from '../../lib/yearly-og';
import { siteName } from '../../lib/meta';
import { featuredWeeks, summarizeYear, type YearlyData } from '../../lib/yearly';

const { held } = summarizeYear(data as YearlyData);

export const GET = () =>
  renderYearlyCard({
    title: String(data.year),
    dateline: `全${held.length}回`,
    footer: siteName,
    topics: featuredWeeks(held).map((week) => week.theme),
  });
