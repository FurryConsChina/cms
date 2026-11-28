import {
  EventCompletenessField,
  EventLocationType,
  EventScale,
  EventStatus,
  EventType,
} from "@/types/event";

export const EventStatusLabel = {
  [EventStatus.EventScheduled]: "正常",
  [EventStatus.EventPostponed]: "延期（未知）",
  [EventStatus.EventRescheduled]: "延期（已知）",
  [EventStatus.EventMovedOnline]: "线上",
  [EventStatus.EventCancelled]: "取消",
};

export const EventScaleLabel = {
  [EventScale.Cosy]: "迷你(0-100)",
  [EventScale.Small]: "小型(100+)",
  [EventScale.Medium]: "中型(500+)",
  [EventScale.Large]: "大型(1000+)",
  [EventScale.XLarge]: "特大型(3000+)",
  [EventScale.XXLarge]: "超特大型(5000+)",
  [EventScale.Mega]: "巨型(10000+)",
};

export const EventStatusColor = {
  [EventStatus.EventScheduled]: "blue",
  [EventStatus.EventPostponed]: "gray",
  [EventStatus.EventRescheduled]: "orange",
  [EventStatus.EventMovedOnline]: "green",
  [EventStatus.EventCancelled]: "red",
};

export const EventTypeLabel = {
  [EventType.AllInCon]: "全能展",
  [EventType.ComicMarket]: "贩售会",
  [EventType.SuitOnlyCon]: "吸毛展",
  [EventType.TravelCon]: "旅游展",
  [EventType.FandomMeetup]: "粉丝见面会等",
};

export const EventLocationTypeLabel = {
  [EventLocationType.Hotel]: "酒店",
  [EventLocationType.Venue]: "场馆",
  [EventLocationType.Online]: "线上",
};

export const EventDefaultThumbnail = {
  default: "fec-event-default-cover.png",
  blank: "fec-event-blank-cover.png",
  cancel: "fec-event-cancel-cover.png",
};

export const EventCompletenessFieldLabel: Record<EventCompletenessField, string> = {
  [EventCompletenessField.Time]: "举办时间",
  [EventCompletenessField.Region]: "举办地区",
  [EventCompletenessField.Place]: "活动场地",
  [EventCompletenessField.Cover]: "封面图",
  [EventCompletenessField.Poster]: "详情海报",
  [EventCompletenessField.Detail]: "展会描述",
  [EventCompletenessField.Sources]: "信息来源",
  [EventCompletenessField.TicketChannels]: "购票渠道",
  [EventCompletenessField.Offers]: "已发布票档",
  [EventCompletenessField.Participants]: "已发布参加者",
};
