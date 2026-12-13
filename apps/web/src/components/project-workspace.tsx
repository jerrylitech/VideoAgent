"use client";

import { createPortal } from "react-dom";

import {
  ArrowLeft,
  ArrowUp,
  BrainCircuit,
  Check,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Copy,
  Download,
  FileCheck2,
  FileText,
  Film,
  Folder,
  FolderOpen,
  Gem,
  GitBranch,
  History,
  Image,
  Link2,
  LoaderCircle,
  Layers3,
  Mail,
  MapPin,
  MessageSquareText,
  Music2,
  Database,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  Save as SaveIcon,
  ScanSearch,
  Send,
  Share2,
  Sparkles,
  TriangleAlert,
  Trash2,
  Upload,
  UserRound,
  Video,
  WandSparkles,
  Wrench,
  X,
} from "lucide-react";
import { landingContent, StreamingText } from "@videoagent/landing";
import { useLocale, useTranslations } from "next-intl";
import {
  type CSSProperties,
  DragEvent,
  FormEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link } from "@/i18n/navigation";
import { resolveApiBaseUrl } from "@/lib/api";
import { MUSIC_LIBRARY } from "@/lib/music-library";
import { extractedConversationAttributes } from "@/lib/settings-attributes";
import { cn } from "@/lib/utils";

type Project = {
  id: string;
  title: string;
  brief: string;
  state: string;
  access_permission: "owner" | "edit" | "view";
  created_at: string;
  updated_at: string;
};

type Shot = {
  id: string;
  index: number;
  revision: number;
  name?: string | null;
  description: string;
  prompt_en: string;
  prompt_zh: string | null;
  duration_seconds: number;
  aspect_ratio: "21:9" | "16:9" | "9:16" | "1:1";
  generation_mode: "text_to_video" | "image_to_video";
  status: string;
};

type ModelRecommendation = {
  provider: string;
  model: string;
  display: string;
  estimated_credits: number;
  score: number;
  reasons: string[];
};

type Character = {
  id: string;
  index: number;
  revision: number;
  name: string;
  description: string;
  prompt_en: string;
  prompt_zh: string | null;
};

type Scene = {
  id: string;
  index: number;
  revision: number;
  name: string;
  description: string;
  location: string;
  prompt_en: string;
  prompt_zh: string | null;
};

type InternalCharacterApply = {
  storyboard: Storyboard;
  character: Character;
  assets: Asset[];
};

type ShotDraft = Pick<
  Shot,
  | "description"
  | "prompt_en"
  | "prompt_zh"
  | "duration_seconds"
  | "aspect_ratio"
  | "generation_mode"
>;

type CharacterDraft = Pick<
  Character,
  "name" | "description" | "prompt_en" | "prompt_zh"
>;

type SceneDraft = Pick<
  Scene,
  "name" | "description" | "location" | "prompt_en" | "prompt_zh"
>;

type Storyboard = {
  id: string;
  project_id: string;
  version: number;
  shots: Shot[];
  characters: Character[];
  scenes: Scene[];
};

type StoryboardVersion = {
  id: string;
  project_id: string;
  revision: number;
  label: string;
  storyboard_version: number;
  shot_count: number;
  character_count: number;
  scene_count: number;
  created_at: string;
};

type CostEstimate = {
  provider: string;
  credits: number;
  duration_seconds: number;
};

type Message = {
  id: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  created_at: string;
  metadata?: Record<string, unknown>;
};

type AgentActivity = {
  id: string;
  run_id: string;
  sequence: number;
  kind:
    | "context"
    | "memory"
    | "skill"
    | "planning"
    | "validation"
    | "state"
    | "reply";
  label: string;
  detail: string | null;
  status: "running" | "completed" | "failed";
  created_at: string;
};

type AgentTurn = {
  user_message: Message;
  assistant_message: Message;
  storyboard: Storyboard;
  workflow: WorkflowState;
};

type WorkflowStage = "concept" | "outline" | "script" | "ready";

type WorkflowState = {
  project_id: string;
  stage: WorkflowStage;
  status: "awaiting_approval" | "approved";
  updated_at: string;
};

type WorkflowDecisionResponse = {
  user_message: Message;
  assistant_message: Message;
  storyboard: Storyboard;
  workflow: WorkflowState;
};

type WorkspaceFolder = {
  id: string;
  name: string;
  created_at: string;
  updated_at: string;
};

type WorkspaceThread = {
  id: string;
  title: string;
  brief: string;
  folder_id: string | null;
  message_count: number;
  preview: string | null;
  stage: WorkflowStage;
  status: "awaiting_approval" | "approved";
  created_at: string;
  updated_at: string;
};

type WorkspaceData = {
  folders: WorkspaceFolder[];
  recents: WorkspaceThread[];
};

type CanvasSelection =
  | { kind: "settings" }
  | { kind: "document"; document: "outline" | "script" }
  | { kind: "shot"; shotId: string }
  | {
      kind: "character";
      characterId: string;
    }
  | {
      kind: "scene";
      sceneId: string;
    }
  | {
      kind: "asset";
      assetId: string;
      section?: "description" | "generation";
    };

type GenerationJob = {
  id: string;
  shot_id: string;
  status:
    | "pending"
    | "submission_uncertain"
    | "submitted"
    | "queued"
    | "running"
    | "succeeded"
    | "failed"
    | "cancelled";
  result_url: string | null;
};

type Asset = {
  id: string;
  project_id: string | null;
  shot_id: string | null;
  kind: "upload" | "generated" | "export" | "cover" | "subtitle" | "music";
  filename: string;
  content_type: string;
  byte_size: number;
  checksum: string;
  permission: "private" | "public";
  content_url: string;
  thumbnail_url?: string;
  created_at: string;
  updated_at: string;
};

type ExportResponse = {
  items: Asset[];
  cover: Asset | null;
};

type ShareLink = {
  id: string;
  asset_id: string;
  token: string;
  share_url: string;
  expires_at: string;
  revoked_at: string | null;
  created_at: string;
};

type ProjectCollaboration = {
  id: string;
  project_id: string;
  permission: "view" | "edit";
  collaborator_email: string | null;
  share_url: string;
  expires_at: string;
  created_at: string;
};

type TimelineClip = {
  id: string;
  start: number;
  duration: number;
  source: {
    type: string;
    text?: string;
    shot_id?: string;
    asset_id?: string;
    track_id?: string;
  };
  transform?: {
    x: number;
    y: number;
    width: number | null;
    height: number | null;
    opacity: number;
  };
  gain_db?: number;
};

type TimelineTrack = {
  id: string;
  type: "video" | "overlay" | "audio";
  clips: TimelineClip[];
};

type TimelinePayload = {
  project_id: string;
  version: number;
  checksum: string;
  spec: {
    version: number;
    canvas: { width: number; height: number; fps: number };
    tracks: TimelineTrack[];
  };
  updated_at: string;
};

type TimelineReviewState = {
  status: "draft" | "in_review" | "approved";
  note: string;
  reviewer_id: string | null;
  checksum: string;
  updated_at: string;
};

type TimelineComment = {
  id: string;
  author_id: string;
  clip_id: string | null;
  body: string;
  resolved: boolean;
  created_at: string;
};

type ShotProgramTemplate = {
  id: string;
  title: string;
  description: string;
  program: unknown;
};

type TimelineReview = {
  checks: { name: string; status: "pass" | "warn" | "fail"; detail: string }[];
  duration_seconds: number | null;
};

type VisualReviewMetricKey =
  | "character_consistency"
  | "style_consistency"
  | "prompt_alignment"
  | "temporal_stability";

type VisualReviewModel = {
  id: string;
  label: string;
};

type VisualReview = {
  asset_id: string;
  model: string;
  overall_score: number;
  metrics: {
    key: VisualReviewMetricKey;
    score: number;
    rationale: string;
  }[];
  summary: string;
  frame_count: number;
  updated_at: string;
};

const API_BASE_URL = resolveApiBaseUrl();
const PRODUCTION_SETTINGS_MARKER = /\n+\s*Production settings:/i;
type ModelChoice = { id: string; label: string; provider: string };

const FALLBACK_VIDEO_MODELS: ModelChoice[] = landingContent.en.composer.models
  .filter((option) => option.id !== "auto")
  .map((option) => ({
    id: option.id,
    label: option.label,
    provider: option.provider,
  }));

const FALLBACK_IMAGE_MODELS: ModelChoice[] = [
  { id: "kling-image-v3_0", label: "Kling/Kling Image 3.0", provider: "Kling" },
  {
    id: "kling-image-v3_0_omni",
    label: "Kling/Kling Image 3.0 Omni",
    provider: "Kling",
  },
  { id: "kling-image-o1", label: "Kling/Kling Image O1", provider: "Kling" },
  { id: "kling-image-v2_1", label: "Kling/Kling Image 2.1", provider: "Kling" },
];

type ModelCataloguePayload = {
  items?: Array<{
    provider?: unknown;
    model?: unknown;
    display?: unknown;
    kind?: unknown;
  }>;
};

function catalogueEntries(payload: ModelCataloguePayload | null, kind: string) {
  if (!payload?.items) return [] as ModelChoice[];
  return payload.items.flatMap((item) =>
    typeof item.provider === "string" &&
    typeof item.model === "string" &&
    typeof item.display === "string" &&
    item.kind === kind
      ? [{ id: item.model, label: item.display, provider: item.provider }]
      : [],
  );
}

function parseCostEstimate(payload: unknown): CostEstimate {
  if (!payload || typeof payload !== "object") {
    throw new Error("estimate-invalid-response");
  }
  const candidate = payload as {
    credits?: unknown;
    duration_seconds?: unknown;
    estimated_credits?: unknown;
    provider?: unknown;
  };
  const credits = Number(candidate.credits ?? candidate.estimated_credits);
  if (!Number.isFinite(credits) || credits < 0) {
    throw new Error("estimate-invalid-credits");
  }
  return {
    provider:
      typeof candidate.provider === "string" && candidate.provider
        ? candidate.provider
        : "auto",
    credits,
    duration_seconds: Number(candidate.duration_seconds ?? 0),
  };
}

function optionalFetch(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response | null> {
  return Promise.resolve()
    .then(() => fetch(input, init))
    .catch(() => null);
}

function taskTypeForBrief(brief: string): "auto" | "reference" | "edit" | "extend" {
  if (/video_extend|extend\s+video/i.test(brief)) return "extend";
  if (/video_edit|product_edit|video\s+edit/i.test(brief)) return "edit";
  if (/reference_remake|reference_to_video|motion_control/i.test(brief)) {
    return "reference";
  }
  return "auto";
}

function creativeBrief(brief: string) {
  return brief.split(PRODUCTION_SETTINGS_MARKER, 1)[0]?.trim() || brief.trim();
}

function productionSettingPairs(brief: string, locale?: string) {
  const settingsLine = brief.match(/Production settings:\s*(.+)/i)?.[1];
  if (!settingsLine) return [];
  const labels = locale?.startsWith("zh")
    ? [
        "技能",
        "Hook",
        "风格",
        "画幅",
        "时长",
        "模型",
        "清晰度",
        "音频",
        "审核",
      ]
    : [
        "Skill",
        "Hook",
        "Style",
        "Frame",
        "Length",
        "Model",
        "Quality",
        "Audio",
        "Review",
      ];
  return settingsLine
    .split("·")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((value, index) => ({
      label: labels[index] ?? `Setting ${index + 1}`,
      value: value.replace(/^(Hook|Audio|Review)\s+/i, ""),
    }));
}

function WorkspaceModelSelect({
  allowProjectDefault = true,
  defaultLabel = "Project default",
  label = "Model",
  onChange,
  options,
  value,
}: {
  allowProjectDefault?: boolean;
  defaultLabel?: string;
  label?: string;
  onChange: (value: string) => void;
  options: ReadonlyArray<{ id: string; label: string }>;
  value: string;
}) {
  return (
    <label className="block min-w-44 text-[12px] text-white/38">
      <span>{label}</span>
      <select
        className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2.5 text-[14px] text-white/78 outline-none transition focus:border-[#1677ff]/45"
        onChange={(event) => onChange(event.target.value)}
        value={value}
      >
        {allowProjectDefault ? (
          <option value="project">{defaultLabel}</option>
        ) : null}
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function AgentActivityTrace({
  activities,
  isWorking,
  locale,
}: {
  activities: AgentActivity[];
  isWorking: boolean;
  locale: string;
}) {
  const chinese = locale.startsWith("zh");
  const labels: Record<AgentActivity["kind"], string> = {
    context: chinese ? "载入项目上下文" : "Load project context",
    memory: chinese ? "读取项目记忆" : "Read project memory",
    skill: chinese ? "检查技能指令" : "Resolve Skill instructions",
    planning: chinese ? "规划故事板" : "Plan the storyboard",
    validation: chinese ? "校验结构结果" : "Validate structured result",
    state: chinese ? "更新项目状态" : "Update project state",
    reply: chinese ? "组织导演回复" : "Compose director reply",
  };
  const active = activities.some((activity) => activity.status === "running");
  const failed = activities.some((activity) => activity.status === "failed");
  const completed = activities.filter(
    (activity) => activity.status === "completed",
  ).length;

  function ActivityIcon({ kind }: { kind: AgentActivity["kind"] }) {
    const className = "h-3.5 w-3.5";
    if (kind === "memory") return <Database className={className} />;
    if (kind === "skill") return <Wrench className={className} />;
    if (kind === "validation") return <FileCheck2 className={className} />;
    if (kind === "planning") return <BrainCircuit className={className} />;
    if (kind === "state") return <Layers3 className={className} />;
    if (kind === "reply") return <MessageSquareText className={className} />;
    return <Sparkles className={className} />;
  }

  return (
    <section
      aria-label={chinese ? "小秘执行过程" : "Agent activity"}
      className="mr-3 overflow-hidden rounded-2xl border border-[#1677ff]/20 bg-[#07101d]/[0.72]"
      data-testid="agent-activity"
    >
      <div className="flex items-center gap-2.5 border-b border-white/[0.06] px-4 py-3">
        <span
          className={cn(
            "grid size-6 shrink-0 place-items-center rounded-lg",
            failed
              ? "bg-red-400/10 text-red-300"
              : active || isWorking
                ? "bg-[#1677ff]/15 text-[#77c8ff]"
                : "bg-emerald-400/10 text-emerald-300",
          )}
        >
          {active || isWorking ? (
            <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
          ) : failed ? (
            <X className="h-3.5 w-3.5" />
          ) : (
            <Check className="h-3.5 w-3.5" />
          )}
        </span>
        <span className="min-w-0 flex-1 text-[13px] font-medium text-white/78">
          {active || isWorking
            ? chinese
              ? "视频小秘正在执行"
              : "VideoAgent is working"
            : failed
              ? chinese
                ? "小秘执行失败"
                : "Agent run failed"
              : chinese
                ? "小秘执行完成"
                : "Agent run complete"}
        </span>
        <span className="rounded-md bg-white/[0.045] px-2 py-1 text-[12px] text-white/38">
          {completed} {chinese ? "步" : completed === 1 ? "step" : "steps"}
        </span>
      </div>
      <ol className="space-y-0.5 px-3 py-2">
        {activities.map((activity) => (
          <li
            className="grid grid-cols-[18px_minmax(0,1fr)] gap-2 rounded-lg px-1.5 py-1.5"
            key={activity.id}
          >
            <span
              className={cn(
                "mt-0.5 grid size-[18px] place-items-center",
                activity.status === "failed"
                  ? "text-red-300"
                  : activity.status === "running"
                    ? "text-[#77c8ff]"
                    : "text-emerald-300/80",
              )}
            >
              {activity.status === "running" ? (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ActivityIcon kind={activity.kind} />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-[12px] font-medium leading-5 text-white/66">
                {labels[activity.kind] ?? activity.label}
              </p>
              {activity.detail ? (
                <p className="mt-0.5 break-words text-[11px] leading-5 text-white/32">
                  {activity.detail}
                </p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function workspaceCopy(locale: string) {
  const chinese = locale.startsWith("zh");
  return chinese
    ? {
        projects: "Projects",
        recent: "Recents",
        conversations: "全部对话",
        newFolder: "新建项目",
        newConversation: "新建对话",
        folderName: "项目名称",
        save: "保存",
        cancel: "取消",
        rename: "重命名项目",
        delete: "删除项目",
        deleteConfirm: "删除这个项目目录？对话不会被删除。",
        dropHere: "拖入对话以收纳",
        leaveFolder: "拖到这里移出项目",
        collapse: "收起导航",
        expand: "展开导航",
        collapseAssets: "收起资产",
        expandAssets: "展开资产",
        collapseAgents: "收起小秘",
        expandAgents: "展开小秘",
        docs: "文档",
        assets: "资产",
        skills: "技能",
        hots: "视频",
        agent: "小秘",
        direction: "过程",
        vision: "对象",
        settings: "配置",
        settingAttributes: "属性",
        description: "描述",
        generation: "生成",
        character: "角色",
        scene: "场地",
        scenes: "场地",
        finalCuts: "成片",
        location: "场地位置",
        versions: "版本",
        savedAt: "保存于",
        notSaved: "尚未保存",
        restore: "回滚",
        restoreConfirm: "回滚到这个故事板版本？当前未保存的修改会被替换。",
        thinking: "思考中",
        noAssets: "当前对话还没有资产。",
        brief: "过程",
        storyboard: "故事板",
        script: "实现",
        scripts: "剧本",
        shots: "镜头",
        outline: "接口",
        media: "媒体",
        uploads: "上传素材",
        generated: "生成素材",
        exported: "成片与导出",
        stage: "审批阶段",
        stageConcept: "整体设定",
        stageOutline: "故事大纲",
        stageScript: "逐场剧本",
        stageReady: "可以生成",
        awaiting: "等待你的批准",
        approved: "已批准",
        approve: "批准并继续",
        refine: "让小秘调整",
        custom: "自定义修改",
        customPlaceholder: "输入你的修改意见，小秘会保持当前阶段并重新规划……",
        apply: "发送修改",
        decisionError: "小秘未能完成这一步，请重试。",
        folderError: "项目目录更新失败。",
        chatPlaceholder: "描述下一步，或向视频小秘提问……",
        send: "发送",
        export: "导出",
        sharing: "分享中……",
        exportReady: "成片已就绪",
        download: "下载",
        share: "分享",
        shareTitle: "分享与协作",
        inviteEmail: "受邀人邮箱（可选）",
        canEdit: "可编辑",
        canView: "仅查看",
        linkAccess: "链接权限",
        createLink: "创建链接",
        copyLink: "复制链接",
        copied: "已复制",
        openLink: "打开链接",
        publish: "发布",
        publishTitle: "发布成片",
        publishPrompt: "作品描述",
        published: "已发布到视频",
        shot: "镜头",
        duration: "时长",
        ratio: "画面比例",
        estimate: "估算积分",
        generate: "生成",
        approvalRequired: "请先在小秘中批准故事，再生成镜头。",
        generating: "生成中……",
        generationWaiting: "生成任务已提交，正在等待视频模型……",
        generationRunning: "视频模型正在生成，通常需要几分钟……",
        generationConfirming: "正在确认任务提交状态……",
        upload: "上传",
        uploading: "上传中……",
        downloadResult: "下载生成内容",
        current: "当前",
        keep: "按当前方向推进",
        adjustTone: "增强情绪张力",
        adjustPace: "收紧节奏",
        adjustHook: "强化开场钩子",
        addBeat: "增加一个叙事节拍",
        commercial: "增强商业转化感",
        readyMessage: "剧本已批准。选择镜头即可估算和生成。",
        projectDefault: "项目默认",
        open: "打开",
        saveDirection: "保存",
        saveSettings: "保存",
        saveDocument: "保存",
        saveOutline: "保存",
        saveScript: "保存",
        characterName: "角色名称",
        imageModel: "图片模型",
        prompt: "提示词",
        characterPrompt: "角色提示词",
        scenePrompt: "场地提示词",
        shotPrompt: "镜头提示词",
        uploadCharacterImage: "上传角色图片",
        uploadSceneImage: "上传场地图片",
        uploadShotReference: "上传镜头参考素材",
        results: "资产",
        takes: "镜头条",
        music: "音乐",
        addMusic: "加入项目",
        uploadMusic: "上传音乐",
        saveCharacter: "保存",
        sceneName: "场地名称",
        sceneDescription: "场地描述",
        videoModel: "视频模型",
        autoModel: "自动推荐",
        autoHint: "根据时长、比例、参考图和偏好自动推荐模型",
        preference: "偏好",
        preferenceBudget: "省预算",
        preferenceBalanced: "均衡",
        preferenceQuality: "画质优先",
        recommendedModel: "推荐",
        reasonRatio: "原生比例",
        reasonDuration: "时长满足",
        reasonReferences: "支持参考图",
        reasonAudio: "支持音频",
        reasonCheapest: "成本最低",
        reasonQuality: "画质最高",
        reasonMock: "Mock 模式",
        taskType: "任务类型",
        audio: "音频",
        shotAudio: "镜头声音",
        auto: "自动",
        referenceRemake: "参考重制",
        edit: "编辑",
        extend: "延长",
        on: "开启",
        off: "关闭",
        resolution: "分辨率",
        shotResolution: "镜头分辨率",
        saveShot: "保存",
        saveScene: "保存",
        copyId: "复制 ID",
        defaultBadge: "默认",
        designatedBadge: "已指定",
        defaultHint: "默认使用第一个结果，点击其他结果可切换。",
        designateAsset: "指定为参考",
        renameAsset: "重命名",
        openAsset: "打开",
        deleteAsset: "删除",
        shareAccess: "协作权限",
        collaborationLink: "协作链接",
        titleLabel: "标题",
        publishedPrompt: "作品描述",
        publishError: "发布失败，请稍后重试。",
      }
    : {
        projects: "Projects",
        recent: "Recents",
        conversations: "All conversations",
        newFolder: "New project",
        newConversation: "New conversation",
        folderName: "Project name",
        save: "Save",
        cancel: "Cancel",
        rename: "Rename project",
        delete: "Delete project",
        deleteConfirm: "Delete this project folder? Conversations will not be deleted.",
        dropHere: "Drop a conversation here",
        leaveFolder: "Drop here to remove from project",
        collapse: "Collapse navigation",
        expand: "Expand navigation",
        collapseAssets: "Collapse assets",
        expandAssets: "Expand assets",
        collapseAgents: "Collapse agents",
        expandAgents: "Expand agents",
        docs: "Docs",
        assets: "Assets",
        skills: "Skills",
        hots: "Videos",
        agent: "Agents",
        direction: "Procedures",
        vision: "Objects",
        settings: "Configs",
        settingAttributes: "Attributes",
        description: "Description",
        generation: "Generation",
        character: "Characters",
        scene: "Scenes",
        scenes: "Scenes",
        finalCuts: "Final Cuts",
        location: "Scene location",
        versions: "Versions",
        savedAt: "Saved at",
        notSaved: "Not saved yet",
        restore: "Restore",
        restoreConfirm:
          "Restore this storyboard version? Unsaved current changes will be replaced.",
        thinking: "Thinking",
        noAssets: "No assets in this conversation yet.",
        brief: "Procedure",
        storyboard: "Storyboard",
        script: "Implementations",
        scripts: "Scripts",
        shots: "Shots",
        outline: "Interfaces",
        media: "Media",
        uploads: "Uploads",
        generated: "Generated",
        exported: "Exports",
        stage: "Approval stage",
        stageConcept: "Overall direction",
        stageOutline: "Story outline",
        stageScript: "Scene script",
        stageReady: "Ready to generate",
        awaiting: "Waiting for your approval",
        approved: "Approved",
        approve: "Approve and continue",
        refine: "Ask the agent to refine",
        custom: "Custom instruction",
        customPlaceholder:
          "Describe a change. The agent will stay on this stage and plan again…",
        apply: "Send instruction",
        decisionError: "The agent could not complete this step. Try again.",
        folderError: "The project folder could not be updated.",
        chatPlaceholder: "Describe the next move or ask VideoAgent…",
        send: "Send",
        export: "Export",
        sharing: "Sharing…",
        exportReady: "Export ready",
        download: "Download",
        share: "Share",
        shareTitle: "Share and collaborate",
        inviteEmail: "Invitee email (optional)",
        canEdit: "Can edit",
        canView: "Can view",
        linkAccess: "Link access",
        createLink: "Create link",
        copyLink: "Copy link",
        copied: "Copied",
        openLink: "Open link",
        publish: "Publish",
        publishTitle: "Publish final cut",
        publishPrompt: "Description",
        published: "Published to Videos",
        shot: "Shot",
        duration: "Duration",
        ratio: "Aspect ratio",
        estimate: "Estimate credits",
        generate: "Generate",
        approvalRequired: "Approve the story in Agents before generating a shot.",
        generating: "Generating…",
        generationWaiting: "The generation job is submitted and waiting for the video model…",
        generationRunning: "The video model is generating the clip. This can take several minutes…",
        generationConfirming: "Confirming the generation submission…",
        upload: "Upload",
        uploading: "Uploading…",
        downloadResult: "Download result",
        current: "Current",
        keep: "Continue with this direction",
        adjustTone: "Raise the emotional stakes",
        adjustPace: "Tighten the pacing",
        adjustHook: "Sharpen the opening hook",
        addBeat: "Add another story beat",
        commercial: "Make it more commercial",
        readyMessage: "The script is approved. Choose a shot to estimate and generate.",
        projectDefault: "Project default",
        open: "Open",
        saveDirection: "Save",
        saveSettings: "Save",
        saveDocument: "Save",
        saveOutline: "Save",
        saveScript: "Save",
        characterName: "Character name",
        imageModel: "Image model",
        prompt: "Prompt",
        characterPrompt: "Character prompt",
        scenePrompt: "Scene prompt",
        shotPrompt: "Shot prompt",
        uploadCharacterImage: "Upload character image",
        uploadSceneImage: "Upload scene image",
        uploadShotReference: "Upload shot reference",
        results: "Assets",
        takes: "Takes",
        music: "Musics",
        addMusic: "Add to project",
        uploadMusic: "Upload music",
        saveCharacter: "Save",
        sceneName: "Scene name",
        sceneDescription: "Scene description",
        videoModel: "Video model",
        autoModel: "Auto (recommended)",
        autoHint: "Recommended from duration, aspect ratio, references and preference",
        preference: "Preference",
        preferenceBudget: "Save budget",
        preferenceBalanced: "Balanced",
        preferenceQuality: "Best quality",
        recommendedModel: "Recommended",
        reasonRatio: "native ratio",
        reasonDuration: "supports duration",
        reasonReferences: "supports references",
        reasonAudio: "supports audio",
        reasonCheapest: "lowest cost",
        reasonQuality: "highest quality",
        reasonMock: "mock mode",
        taskType: "Task type",
        audio: "Audio",
        shotAudio: "Shot audio",
        auto: "Auto",
        referenceRemake: "Reference remake",
        edit: "Edit",
        extend: "Extend",
        on: "On",
        off: "Off",
        resolution: "Resolution",
        shotResolution: "Shot resolution",
        saveShot: "Save",
        saveScene: "Save",
        copyId: "Copy ID",
        defaultBadge: "Default",
        designatedBadge: "Selected",
        defaultHint: "The first result is the default; click another result to switch.",
        designateAsset: "Use as reference",
        renameAsset: "Rename",
        openAsset: "Open",
        deleteAsset: "Delete",
        shareAccess: "Collaboration access",
        collaborationLink: "Collaboration link",
        titleLabel: "Title",
        publishedPrompt: "Published video description",
        publishError: "The final cut could not be published.",
      };
}

function formatVersionTimestamp(value: string, locale: string) {
  const parts = new Intl.DateTimeFormat(locale, {
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
    minute: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")} ${part("hour")}:${part("minute")}`;
}

type WorkspaceHistoryProps = {
  activeProjectId: string;
  collapsed: boolean;
  draggingThreadId: string | null;
  locale: string;
  openFolders: string[];
  workspace: WorkspaceData;
  onBeginDrag: (event: DragEvent<HTMLElement>, threadId: string) => void;
  onDeleteFolder: (folder: WorkspaceFolder) => void;
  onDrop: (event: DragEvent<HTMLElement>, folderId: string | null) => void;
  onNewFolder: () => void;
  onRenameFolder: (folder: WorkspaceFolder) => void;
  onToggleCollapsed: () => void;
  onToggleFolder: (folderId: string) => void;
};

function WorkspaceHistory({
  activeProjectId,
  collapsed,
  draggingThreadId,
  locale,
  openFolders,
  workspace,
  onBeginDrag,
  onDeleteFolder,
  onDrop,
  onNewFolder,
  onRenameFolder,
  onToggleCollapsed,
  onToggleFolder,
}: WorkspaceHistoryProps) {
  const copy = workspaceCopy(locale);
  const [historySections, setHistorySections] = useState({
    projects: true,
    recents: true,
  });
  const primaryNavItems = [
    { href: "/#agents", icon: Sparkles, label: copy.agent },
    { href: "/#skills", icon: Video, label: copy.skills },
    { href: "/#hots", icon: Film, label: copy.hots },
    { href: "/#assets", icon: Layers3, label: copy.assets },
    { href: "/#docs", icon: FileText, label: copy.docs },
  ] as const;

  if (collapsed) {
    return (
      <aside className="flex w-[76px] min-h-0 shrink-0 flex-col items-center border-white/[0.07] bg-[#0d0c0a] py-3 xl:mb-5 xl:ml-5 xl:rounded-[26px] xl:border">
        <span className="grid size-10 place-items-center rounded-xl bg-[#1677ff] text-white">
          <Clapperboard className="h-5 w-5" />
        </span>
        <nav className="mt-5 grid gap-2" aria-label="Main navigation">
          {primaryNavItems.map(({ href, icon: Icon, label }) => (
            <a
              aria-label={label}
              className="grid size-10 place-items-center rounded-xl text-white/42 hover:bg-white/[0.06] hover:text-white"
              href={`/${locale}${href}`}
              key={label}
              title={label}
            >
              <Icon className="h-[18px] w-[18px]" />
            </a>
          ))}
        </nav>
        <button
          aria-label={copy.expand}
          className="mt-auto grid size-10 place-items-center rounded-xl text-white/50 hover:bg-white/[0.06] hover:text-white"
          onClick={onToggleCollapsed}
          type="button"
        >
          <PanelLeftOpen className="h-4 w-4" />
        </button>
      </aside>
    );
  }

  const recentThreads = workspace.recents.filter((thread) => !thread.folder_id);
  const assignedByFolder = new Map<string, WorkspaceThread[]>();
  for (const thread of recentThreads) {
    if (!thread.folder_id) continue;
    const items = assignedByFolder.get(thread.folder_id) ?? [];
    items.push(thread);
    assignedByFolder.set(thread.folder_id, items);
  }

  function threadRow(thread: WorkspaceThread) {
    return (
      <a
        aria-current={thread.id === activeProjectId ? "page" : undefined}
        className={cn(
          "group relative block rounded-xl border px-3 py-2.5 transition",
          thread.id === activeProjectId
            ? "border-transparent bg-[#1677ff]/[0.14] text-[#8fdcff]"
            : "border-transparent hover:border-white/[0.08] hover:bg-white/[0.035]",
        )}
        draggable
        href={`#conversation/${thread.id}`}
        key={thread.id}
        onClick={(event) => {
          event.preventDefault();
          window.history.pushState(null, "", `#conversation/${thread.id}`);
          window.dispatchEvent(new Event("hashchange"));
        }}
        onDragStart={(event) => onBeginDrag(event, thread.id)}
      >
        <strong
          className={cn(
            "truncate text-[18px] font-medium",
            thread.id === activeProjectId ? "text-[#8fdcff]" : "text-white/78",
          )}
        >
          {thread.title}
        </strong>
      </a>
    );
  }

  return (
    <aside className="flex w-[280px] min-h-0 shrink-0 flex-col border-white/[0.07] bg-[#0d0c0a] xl:mb-5 xl:ml-5 xl:rounded-[26px] xl:border">
      <div
        className="flex h-14 items-center justify-between px-4"
        data-testid="workspace-header-history"
      >
        <Link className="flex items-center gap-2.5 text-[18px] font-semibold" href="/">
          <span className="grid size-8 place-items-center rounded-lg bg-[#1677ff] text-white">
            <PlayIcon />
          </span>
          {locale.startsWith("zh") ? "视频小秘" : "VideoAgent"}
        </Link>
        <button
          aria-label={copy.collapse}
          className="grid size-8 place-items-center rounded-lg text-[#4facff] hover:bg-[#1677ff]/10 hover:text-[#9bd8ff]"
          onClick={onToggleCollapsed}
          type="button"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>

      <nav
        className="grid gap-1 border-t border-white/10 px-3 py-3"
        aria-label="Main navigation"
      >
        {primaryNavItems.map(({ href, icon: Icon, label }) => (
          <a
            className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-[18px] text-white/48 transition hover:bg-white/[0.04] hover:text-white"
            href={`/${locale}${href}`}
            key={label}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </a>
        ))}
      </nav>

      <div className="conversation-history-scroll min-h-0 flex-1 overflow-y-auto border-t border-white/10 px-3 py-3">
        <div className="flex items-center justify-between px-2">
          <button
            className="text-[18px] font-medium text-white/42 hover:text-white/72"
            onClick={() =>
              setHistorySections((current) => ({
                ...current,
                projects: !current.projects,
              }))
            }
            type="button"
          >
            {historySections.projects ? (
              <ChevronDown className="mr-1.5 inline h-4 w-4" />
            ) : (
              <ChevronRight className="mr-1.5 inline h-4 w-4" />
            )}
            {copy.projects}
          </button>
          <button
            aria-label={copy.newFolder}
            className="sidebar-history-add grid size-7 place-items-center rounded-lg bg-transparent text-white/38 hover:bg-white/[0.06] hover:text-white"
            onClick={onNewFolder}
            type="button"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
        {historySections.projects ? (
          <div className="mt-2 space-y-1">
          {workspace.folders.length === 0 ? (
            <button
              className="w-full rounded-xl border border-dashed border-white/[0.09] px-3 py-3 text-left text-[12px] text-white/28 hover:border-[#1677ff]/30"
              onClick={onNewFolder}
              type="button"
            >
              {copy.newFolder}
            </button>
          ) : null}
          {workspace.folders.map((folder) => {
            const folderThreads = assignedByFolder.get(folder.id) ?? [];
            const open = openFolders.includes(folder.id);
            return (
              <div
                className={cn(
                  "rounded-xl border border-transparent transition",
                  draggingThreadId && "border-[#1677ff]/15 bg-[#1677ff]/[0.03]",
                )}
                key={folder.id}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => onDrop(event, folder.id)}
              >
                <div className="group flex items-center">
                  <button
                    className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-[18px] text-white/62"
                    onClick={() => onToggleFolder(folder.id)}
                    type="button"
                  >
                    {open ? (
                      <ChevronDown className="h-3.5 w-3.5 text-white/30" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-white/30" />
                    )}
                    <span className="truncate">{folder.name}</span>
                  </button>
                  <button
                    aria-label={copy.rename}
                    className="mr-0.5 hidden size-7 place-items-center rounded-lg text-white/30 hover:bg-white/[0.06] hover:text-white group-hover:grid"
                    onClick={() => onRenameFolder(folder)}
                    type="button"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    aria-label={copy.delete}
                    className="mr-1 hidden size-7 place-items-center rounded-lg text-white/30 hover:bg-red-400/10 hover:text-red-300 group-hover:grid"
                    onClick={() => onDeleteFolder(folder)}
                    type="button"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {open ? (
                  <div className="space-y-1 px-2 pb-2 pl-6">
                    {folderThreads.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-white/[0.08] px-3 py-2 text-[11px] text-white/24">
                        {copy.dropHere}
                      </p>
                    ) : (
                      folderThreads.map(threadRow)
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
          </div>
        ) : null}

        <div
          className="mt-4"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => onDrop(event, null)}
        >
          <div className="flex items-center justify-between px-2">
            <button
              className="text-[18px] font-medium text-white/42 hover:text-white/72"
              onClick={() =>
                setHistorySections((current) => ({
                  ...current,
                  recents: !current.recents,
                }))
              }
              type="button"
            >
              {historySections.recents ? (
                <ChevronDown className="mr-1.5 inline h-4 w-4" />
              ) : (
                <ChevronRight className="mr-1.5 inline h-4 w-4" />
              )}
              {copy.recent}
            </button>
            <a
              aria-label={copy.newConversation}
              className="sidebar-history-add grid size-7 place-items-center rounded-lg bg-transparent text-white/38 hover:bg-white/[0.06] hover:text-white"
              href="#agents"
            >
              <Plus className="h-4 w-4" />
            </a>
          </div>
          {historySections.recents ? (
            <div className="mt-2 space-y-1">
              {recentThreads.map(threadRow)}
            </div>
          ) : null}
        </div>
      </div>
    </aside>
  );
}

function PlayIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24">
      <path d="M8 5.5v13l10-6.5-10-6.5Z" fill="currentColor" />
    </svg>
  );
}

type ApprovalCardProps = {
  copy: ReturnType<typeof workspaceCopy>;
  customOpen: boolean;
  customValue: string;
  isWorking: boolean;
  stage: WorkflowStage;
  onCustomOpen: () => void;
  onCustomValue: (value: string) => void;
  onDecision: (
    choice: "approve" | "refine" | "custom",
    instruction?: string,
  ) => void;
};

function ApprovalCard({
  copy,
  customOpen,
  customValue,
  isWorking,
  stage,
  onCustomOpen,
  onCustomValue,
  onDecision,
}: ApprovalCardProps) {
  const options =
    stage === "concept"
      ? [
          { label: copy.keep, choice: "approve" as const },
          { label: copy.adjustTone, choice: "refine" as const },
          { label: copy.commercial, choice: "refine" as const },
        ]
      : stage === "outline"
        ? [
            { label: copy.keep, choice: "approve" as const },
            { label: copy.addBeat, choice: "refine" as const },
            { label: copy.adjustPace, choice: "refine" as const },
          ]
        : [
            { label: copy.keep, choice: "approve" as const },
            { label: copy.adjustHook, choice: "refine" as const },
            { label: copy.adjustPace, choice: "refine" as const },
          ];

  return (
    <div className="rounded-2xl border border-[#1677ff]/25 bg-[#1677ff]/[0.055] p-3.5">
      <div className="flex items-center gap-2">
        <span className="size-2 rounded-full bg-[#1677ff]" />
        <p className="text-[12px] font-medium text-[#9bd3ff]">{copy.awaiting}</p>
      </div>
      <div className="mt-3 space-y-2">
        {options.map((option) => (
          <button
            className="flex w-full items-center justify-between rounded-xl border border-white/[0.09] bg-black/15 px-3 py-2.5 text-left text-[12px] text-white/70 transition hover:border-[#1677ff]/35 hover:bg-[#1677ff]/[0.07] hover:text-white"
            disabled={isWorking}
            key={`${option.choice}-${option.label}`}
            onClick={() =>
              onDecision(
                option.choice,
                option.choice === "approve" ? undefined : option.label,
              )
            }
            type="button"
          >
            {option.choice === "approve" ? (
              <Check className="h-3.5 w-3.5 text-[#73c5ff]" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 text-[#73c5ff]" />
            )}
            <span className="flex-1">{option.label}</span>
            <ChevronRight className="h-3.5 w-3.5 text-white/25" />
          </button>
        ))}
        <button
          className={cn(
            "flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-[12px] transition",
            customOpen
              ? "border-[#1677ff]/40 bg-[#1677ff]/[0.08] text-white"
              : "border-dashed border-white/[0.12] text-white/55 hover:border-white/25 hover:text-white",
          )}
          onClick={onCustomOpen}
          type="button"
        >
          <Pencil className="h-3.5 w-3.5" />
          <span className="flex-1">{copy.custom}</span>
        </button>
        {customOpen ? (
          <div className="rounded-xl border border-white/[0.09] bg-black/20 p-2">
            <textarea
              autoFocus
              className="min-h-20 w-full resize-none bg-transparent px-2 py-1 text-[12px] leading-5 text-white outline-none placeholder:text-white/25"
              onChange={(event) => onCustomValue(event.target.value)}
              placeholder={copy.customPlaceholder}
              value={customValue}
            />
            <button
              className="mt-1 w-full rounded-lg bg-[#1677ff] px-3 py-2 text-[12px] font-semibold text-white disabled:opacity-40"
              disabled={isWorking || !customValue.trim()}
              onClick={() => onDecision("custom", customValue)}
              type="button"
            >
              {copy.apply}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function shortLabel(text: string): string {
  const cleaned = (text ?? "")
    .replace(/[\s，。！？、；：,.!?;:“”"'（）()\[\]]+/g, " ")
    .trim();
  if (!cleaned) return "";
  if (/[\u4e00-\u9fff]/.test(cleaned)) {
    return cleaned.replace(/\s+/g, "").slice(0, 5);
  }
  return cleaned.split(/\s+/).slice(0, 2).join(" ");
}

function AssetResultList({
  assets,
  copy,
  selectedAssetId,
  takeNumbers = false,
  onDelete,
  onOpen,
  onSelect,
}: {
  assets: Asset[];
  copy: ReturnType<typeof workspaceCopy>;
  selectedAssetId?: string;
  takeNumbers?: boolean;
  onDelete: (asset: Asset) => void;
  onOpen: (asset: Asset) => void;
  onSelect: (assetId: string | null) => void;
}) {
  const [menu, setMenu] = useState<{ asset: Asset; x: number; y: number } | null>(
    null,
  );

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [menu]);

  if (assets.length === 0) return null;
  const fallbackId = assets[0]?.id;
  const effectiveSelectedId = selectedAssetId ?? fallbackId;
  const menuLayer =
    menu && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed z-[100] min-w-44 rounded-xl border border-white/[0.12] bg-[#15120e] p-1 shadow-2xl"
            onPointerDown={(event) => event.stopPropagation()}
            style={{
              left: Math.min(menu.x, window.innerWidth - 200),
              top: Math.min(menu.y, window.innerHeight - 220),
            }}
          >
            <button
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-white/72 hover:bg-white/[0.06] hover:text-white"
              onClick={() => {
                onSelect(menu.asset.id);
                setMenu(null);
              }}
              type="button"
            >
              {copy.designateAsset}
            </button>
            <button
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-white/72 hover:bg-white/[0.06] hover:text-white"
              onClick={() => {
                onOpen(menu.asset);
                setMenu(null);
              }}
              type="button"
            >
              {copy.openAsset}
            </button>
            <button
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-white/72 hover:bg-white/[0.06] hover:text-white"
              onClick={() => {
                void navigator.clipboard?.writeText(menu.asset.id);
                setMenu(null);
              }}
              type="button"
            >
              {copy.copyId}
            </button>
            <a
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-white/72 hover:bg-white/[0.06] hover:text-white"
              download={menu.asset.filename}
              href={
                menu.asset.content_url ??
                `/api/account/assets/${menu.asset.id}/content`
              }
              onClick={() => setMenu(null)}
            >
              {copy.download}
            </a>
            <button
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] text-red-300/80 hover:bg-red-400/10 hover:text-red-300"
              onClick={() => {
                onDelete(menu.asset);
                setMenu(null);
              }}
              type="button"
            >
              {copy.deleteAsset}
            </button>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="flex flex-wrap gap-1">
        {assets.length > 1 && !selectedAssetId ? (
          <p className="w-full px-1 pb-1 text-[10px] leading-4 text-amber-200/60">
            {copy.defaultHint}
          </p>
        ) : null}
        {assets.map((asset, index) => {
          const designated = effectiveSelectedId === asset.id;
          const source =
            asset.content_url ?? `/api/account/assets/${asset.id}/content`;
          return (
            <button
              aria-label={asset.filename}
              aria-pressed={designated}
              className={cn(
                "group relative h-8 w-12 shrink-0 overflow-hidden rounded-md border transition",
                designated
                  ? "border-emerald-400/70"
                  : "border-white/[0.06] hover:border-white/[0.18]",
              )}
              key={asset.id}
              onClick={() => {
                onSelect(asset.id);
                onOpen(asset);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ asset, x: event.clientX, y: event.clientY });
              }}
              title={asset.filename}
              type="button"
            >
              <img
                alt={asset.filename}
                className="h-full w-full object-cover"
                loading="lazy"
                src={
                  asset.thumbnail_url ??
                  `/api/account/assets/${asset.id}/thumbnail`
                }
              />
              {takeNumbers ? (
                <span className="absolute bottom-0.5 left-0.5 rounded bg-black/65 px-1 text-[9px] leading-4 text-white/75">
                  {index + 1}
                </span>
              ) : null}
              {designated ? (
                <span className="absolute right-1 top-1 grid size-4 place-items-center rounded-full bg-emerald-500 text-[#08110a]">
                  <Check className="h-3 w-3" strokeWidth={3} />
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {menuLayer}
    </>
  );
}

type AssetsTreeProps = {
  assets: Asset[];
  collapsed: boolean;
  copy: ReturnType<typeof workspaceCopy>;
  locale: string;
  onAddMusic: (trackId: string) => void;
  onUploadMusic: (file: File) => void;
  onDeleteAsset: (asset: Asset) => void;
  onResizeStart: (event: ReactPointerEvent<HTMLButtonElement>) => void;
  onSelectAsset: (
    resourceType: "shot" | "character" | "scene",
    resourceId: string,
    assetId: string | null,
  ) => void;
  selected: CanvasSelection;
  selectedResourceAssets: Record<string, string>;
  storyboard: Storyboard | null;
  versions: StoryboardVersion[];
  onSelect: (selection: CanvasSelection) => void;
  onRestoreVersion: (version: StoryboardVersion) => void;
  onToggleCollapsed: () => void;
};

function AssetsTree({
  assets,
  collapsed,
  copy,
  locale,
  onAddMusic,
  onUploadMusic,
  onDeleteAsset,
  onResizeStart,
  onSelectAsset,
  selected,
  selectedResourceAssets,
  storyboard,
  versions,
  onSelect,
  onRestoreVersion,
  onToggleCollapsed,
}: AssetsTreeProps) {
  const [sections, setSections] = useState({
    direction: true,
    vision: true,
    character: true,
    scene: true,
    music: true,
    shots: true,
    finalCuts: true,
  });
  const selectedClass =
    "border-[#1677ff]/30 bg-[#1677ff]/[0.08] text-white";
  const idleClass =
    "border-transparent text-white/50 hover:border-white/[0.07] hover:bg-white/[0.03] hover:text-white/75";

  if (collapsed) {
    return (
      <aside className="flex w-full min-h-0 flex-col items-center border-r border-white/[0.07] bg-[#0b0a08]/[0.82] backdrop-blur-xl">
        <div
          className="grid h-[88px] shrink-0 place-items-center border-b border-white/[0.07] bg-[#0b0a08]/[0.96]"
          data-testid="workspace-header-assets"
        >
          <button
            aria-label={copy.expandAssets}
            className="grid size-8 place-items-center rounded-lg text-[#4facff] hover:bg-[#1677ff]/10"
            onClick={onToggleCollapsed}
            type="button"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
        <button
          className="mt-3 grid place-items-center gap-3 rounded-xl px-2 py-3 text-[#4facff] hover:bg-[#1677ff]/10"
          onClick={onToggleCollapsed}
          type="button"
        >
          <Layers3 className="h-5 w-5" />
          <span className="[writing-mode:vertical-rl] text-[13px] tracking-[0.08em]">
            {copy.assets}
          </span>
        </button>
      </aside>
    );
  }

  function sectionButton(
    key: keyof typeof sections,
    label: string,
    nested = false,
  ) {
    const DirectoryIcon = sections[key] ? FolderOpen : Folder;
    return (
      <button
        className={cn(
          "flex w-full items-center gap-2 rounded-lg py-2 pr-2 text-left text-[15px] font-semibold text-white/48 hover:bg-white/[0.035] hover:text-white/72",
          nested ? "pl-7" : "pl-2",
        )}
        onClick={() =>
          setSections((current) => ({ ...current, [key]: !current[key] }))
        }
        type="button"
      >
        {sections[key] ? (
          <ChevronDown className="h-3 w-3" />
        ) : (
          <ChevronRight className="h-3 w-3" />
        )}
        <DirectoryIcon className="h-4 w-4 text-[#6eb8ff]" />
        {label}
      </button>
    );
  }

  const characters = storyboard?.characters ?? [];
  const scenes = storyboard?.scenes ?? [];
  const sourceAssets = assets.filter(
    (asset) => !["export", "cover"].includes(asset.kind),
  );
  const finalCutAssets = assets.filter((asset) => asset.kind === "export");

  return (
    <aside className="relative flex w-full min-h-0 min-w-0 shrink-0 flex-col border-r border-white/[0.07] bg-[#0b0a08]/[0.72] backdrop-blur-lg">
      <button
        aria-label="Resize assets pane"
        className="absolute -right-1 top-0 z-20 hidden h-full w-2 cursor-col-resize bg-transparent xl:block"
        onPointerDown={onResizeStart}
        type="button"
      />
      <div
        className="flex h-[88px] items-center justify-between border-b border-white/[0.07] bg-[#0b0a08]/[0.96] px-4"
        data-testid="workspace-header-assets"
      >
        <span className="flex items-center gap-2 text-[12px] font-medium text-white/82">
          <Layers3 className="h-4 w-4 text-[#6eb8ff]" />
          {copy.assets}
        </span>
        <button
          aria-label={copy.collapseAssets}
          className="grid size-8 place-items-center rounded-lg text-[#4facff] hover:bg-[#1677ff]/10"
          onClick={onToggleCollapsed}
          type="button"
        >
          <PanelLeftClose className="h-4 w-4" />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        <div className="space-y-1">
          {sectionButton("direction", copy.direction)}
          {sections.direction ? (
            <div className="space-y-1 pl-3">
              <button
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12px] transition",
                  selected.kind === "settings" ? selectedClass : idleClass,
                )}
                onClick={() => onSelect({ kind: "settings" })}
                type="button"
              >
                <FileText className="h-3.5 w-3.5 text-[#4facff]" />
                {copy.settings}
              </button>
              <button
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12px] transition",
                  selected.kind === "document" && selected.document === "outline"
                    ? selectedClass
                    : idleClass,
                )}
                onClick={() => onSelect({ kind: "document", document: "outline" })}
                type="button"
              >
                <FileText className="h-3.5 w-3.5 text-[#4facff]" />
                {copy.outline}
              </button>
              <button
                className={cn(
                  "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12px] transition",
                  selected.kind === "document" && selected.document === "script"
                    ? selectedClass
                    : idleClass,
                )}
                onClick={() => onSelect({ kind: "document", document: "script" })}
                type="button"
              >
                <FileText className="h-3.5 w-3.5 text-[#4facff]" />
                {copy.script}
              </button>
            </div>
          ) : null}

          {sectionButton("vision", copy.vision)}
          {sections.vision ? (
            <div className="space-y-1 pl-3">
              {sectionButton("character", copy.character, true)}
              {sections.character ? (
                <div className="space-y-1 pl-7">
                  {characters.map((character) => (
                    <div className="space-y-1" key={character.id}>
                      <button
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] transition",
                          selected.kind === "character" &&
                            selected.characterId === character.id
                            ? "bg-[#1677ff]/[0.08] text-white"
                            : "text-white/58 hover:bg-white/[0.03] hover:text-white/78",
                        )}
                        onClick={() =>
                          onSelect({
                            kind: "character",
                            characterId: character.id,
                          })
                        }
                        type="button"
                      >
                        <UserRound className="h-4 w-4 shrink-0 text-[#6eb8ff]" />
                        <span className="truncate">{character.name}</span>
                      </button>
                        <div className="mt-1 pl-2">
                          <AssetResultList
  copy={copy}
                            assets={sourceAssets.filter(
                              (asset) =>
                                asset.content_type.startsWith("image/") &&
                                asset.filename.startsWith(
                                  `character-${character.id}-`,
                                ),
                            )}
                            onDelete={onDeleteAsset}
                            onOpen={(asset) =>
                              onSelect({
                                kind: "asset",
                                assetId: asset.id,
                                section: "generation",
                              })
                            }
                            onSelect={(assetId) =>
                              void onSelectAsset(
                                "character",
                                character.id,
                                assetId,
                              )
                            }
                            selectedAssetId={
                              selectedResourceAssets[
                                `character:${character.id}`
                              ]
                            }
                          />
                        </div>
                      </div>
                  ))}
                </div>
              ) : null}

              {sectionButton("scene", copy.scenes, true)}
              {sections.scene ? (
                <div className="space-y-1 pl-7">
                  {scenes.map((scene) => (
                    <div className="space-y-1" key={scene.id}>
                      <button
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] transition",
                          selected.kind === "scene" &&
                            selected.sceneId === scene.id
                            ? "bg-[#1677ff]/[0.08] text-white"
                            : "text-white/58 hover:bg-white/[0.03] hover:text-white/78",
                        )}
                        onClick={() =>
                          onSelect({
                            kind: "scene",
                            sceneId: scene.id,
                          })
                        }
                        type="button"
                      >
                        <MapPin className="h-4 w-4 shrink-0 text-[#6eb8ff]" />
                        <span className="truncate">{scene.name}</span>
                      </button>
                      <div className="mt-1 pl-2">
                        <AssetResultList
  copy={copy}
                          assets={sourceAssets.filter(
                            (asset) =>
                              asset.content_type.startsWith("image/") &&
                              asset.filename.startsWith(`scene-${scene.id}-`),
                          )}
                          onDelete={onDeleteAsset}
                          onOpen={(asset) =>
                            onSelect({
                              kind: "asset",
                              assetId: asset.id,
                              section: "generation",
                            })
                          }
                          onSelect={(assetId) =>
                            void onSelectAsset("scene", scene.id, assetId)
                          }
                          selectedAssetId={
                            selectedResourceAssets[`scene:${scene.id}`]
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              {sectionButton("music", copy.music, true)}
              {sections.music ? (
                <div className="space-y-1 pl-7">
                  {MUSIC_LIBRARY.map((track) => (
                    <div
                      className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] text-white/58"
                      key={track.id}
                    >
                      <Music2 className="h-4 w-4 shrink-0 text-[#6eb8ff]" />
                      <span className="min-w-0 flex-1 truncate">
                        {track.title}
                      </span>
                      <button
                        aria-label={`${copy.addMusic} ${track.title}`}
                        className="grid size-6 shrink-0 place-items-center rounded-md border border-white/[0.1] text-[#7bc6ff] hover:border-[#1677ff]/45"
                        onClick={() => onAddMusic(track.id)}
                        title={copy.addMusic}
                        type="button"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                  {assets
                    .filter(
                      (asset) =>
                        asset.content_type.startsWith("audio/") &&
                        asset.kind !== "export",
                    )
                    .map((asset) => (
                      <div
                        className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12px] text-white/48"
                        key={asset.id}
                      >
                        <Music2 className="h-4 w-4 shrink-0 text-[#4facff]" />
                        <span className="min-w-0 flex-1 truncate" title={asset.filename}>
                          {asset.filename}
                        </span>
                        <button
                          aria-label={locale.startsWith("zh") ? `删除 ${asset.filename}` : `Delete ${asset.filename}`}
                          className="grid size-6 shrink-0 place-items-center rounded-md text-white/30 hover:text-red-300"
                          onClick={() => onDeleteAsset(asset)}
                          type="button"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-[12px] text-[#7bc6ff] hover:bg-white/[0.03]">
                    <Upload className="h-4 w-4" />
                    {copy.uploadMusic}
                    <input
                      accept="audio/mpeg,audio/wav,audio/x-wav"
                      aria-label={copy.uploadMusic}
                      className="hidden"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        event.currentTarget.value = "";
                        if (file) onUploadMusic(file);
                      }}
                      type="file"
                    />
                  </label>
                </div>
              ) : null}

              {sectionButton("shots", copy.shots, true)}
              {sections.shots ? (
                <div className="space-y-1 pl-7">
                  {storyboard?.shots.map((shot) => (
                    <div className="space-y-0.5" key={shot.id}>
                      <button
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[12px] transition",
                          selected.kind === "shot" &&
                            selected.shotId === shot.id
                            ? "bg-[#1677ff]/[0.08] text-white"
                            : "text-white/58 hover:bg-white/[0.03] hover:text-white/78",
                        )}
                        aria-label={`${copy.shot} ${shot.index + 1}`}
                        onClick={() =>
                          onSelect({ kind: "shot", shotId: shot.id })
                        }
                        type="button"
                      >
                        <Clapperboard className="h-4 w-4 shrink-0 text-[#6eb8ff]" />
                        <span
                          className="truncate text-[11px] font-medium text-white/85"
                          title={shot.description}
                        >
                          {shot.name || shortLabel(shot.description)}
                        </span>
                      </button>
                      <div className="pl-6">
                        <AssetResultList
                          copy={copy}
                          takeNumbers
                          assets={sourceAssets.filter(
                            (asset) => asset.shot_id === shot.id,
                          )}
                          onDelete={onDeleteAsset}
                          onOpen={(asset) =>
                            onSelect({
                              kind: "asset",
                              assetId: asset.id,
                              section: "generation",
                            })
                          }
                          onSelect={(assetId) =>
                            void onSelectAsset("shot", shot.id, assetId)
                          }
                          selectedAssetId={
                            selectedResourceAssets[`shot:${shot.id}`]
                          }
                        />
                      </div>
                    </div>
                  ))}
                  {sourceAssets
                    .filter(
                      (asset) =>
                        asset.shot_id === null &&
                        !asset.filename.startsWith("character-") &&
                        !asset.filename.startsWith("scene-"),
                    )
                    .map((asset) => (
                        <button
                          className={cn(
                            "flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-left text-[12px] transition",
                            selected.kind === "asset" &&
                              selected.assetId === asset.id
                              ? "bg-[#1677ff]/[0.07] text-white/82"
                              : "text-white/40 hover:bg-white/[0.025] hover:text-white/70",
                          )}
                          onClick={() =>
                            onSelect({
                              kind: "asset",
                              assetId: asset.id,
                              section: "generation",
                            })
                          }
                          key={asset.id}
                          type="button"
                        >
                          <Film className="h-3.5 w-3.5 text-[#4facff]" />
                          <span className="truncate">{asset.filename}</span>
                        </button>
                    ))}
                </div>
              ) : null}

              {sectionButton("finalCuts", copy.finalCuts, true)}
              {sections.finalCuts ? (
                <div className="space-y-1 pl-7">
                  {finalCutAssets.map((asset) => (
                    <button
                      className={cn(
                        "flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[12px] transition",
                        selected.kind === "asset" &&
                          selected.assetId === asset.id
                          ? selectedClass
                          : idleClass,
                      )}
                      key={asset.id}
                      onClick={() =>
                        onSelect({ kind: "asset", assetId: asset.id })
                      }
                      type="button"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="flex items-center gap-2">
                          <Film className="h-3.5 w-3.5 shrink-0 text-[#4facff]" />
                          <span className="truncate">{asset.filename}</span>
                          <time
                            className="ml-auto shrink-0 text-white/28"
                            dateTime={asset.created_at}
                          >
                            {asset.created_at.slice(0, 10)}
                          </time>
                        </span>
                        <img
                          alt=""
                          className="h-12 w-20 rounded-md border border-white/[0.08] bg-black/40 object-cover"
                          loading="lazy"
                          src={
                            asset.thumbnail_url ??
                            `/api/account/assets/${asset.id}/thumbnail`
                          }
                        />
                      </span>
                    </button>
                  ))}
                </div>
              ) : null}

            </div>
          ) : null}

          <div className="mt-3 border-t border-white/[0.07] pt-3">
            <div className="flex items-center gap-2 px-2 py-2 text-[15px] font-semibold text-white/48">
              <History className="h-4 w-4 text-[#6eb8ff]" />
              {copy.versions}
            </div>
            <div className="space-y-1">
              {versions.map((version) => (
                <div
                  className="group flex items-center gap-2 rounded-lg border border-transparent px-3 py-2 text-[12px] text-white/52 hover:border-white/[0.07] hover:bg-white/[0.03]"
                  key={version.id}
                >
                  <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#4facff]" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium text-white/72">
                      v{version.revision} · {version.label}
                    </span>
                    <time
                      className="mt-0.5 block text-[10px] text-white/28"
                      dateTime={version.created_at}
                    >
                      {formatVersionTimestamp(version.created_at, locale)}
                    </time>
                  </span>
                  <button
                    aria-label={`${copy.restore} v${version.revision}`}
                    className="grid size-7 shrink-0 place-items-center rounded-md text-white/32 hover:bg-white/[0.05] hover:text-[#8fdcff]"
                    onClick={() => onRestoreVersion(version)}
                    title={copy.restore}
                    type="button"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}

export function ProjectWorkspace({
  projectId,
  embedded = false,
}: {
  projectId: string;
  embedded?: boolean;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  const [project, setProject] = useState<Project | null>(null);
  const [modelChoices, setModelChoices] = useState<{
    video: ModelChoice[];
    image: ModelChoice[];
  }>({ video: FALLBACK_VIDEO_MODELS, image: FALLBACK_IMAGE_MODELS });

  const selectedModelRoute = useCallback(
    (modelId: string) => {
      if (modelId === "project") return {};
      const option = [...modelChoices.video, ...modelChoices.image].find(
        (item) => item.id === modelId,
      );
      if (!option) return {};
      return {
        provider: option.provider.toLowerCase() as "kling" | "pippit" | "wanx",
        model: option.id,
      };
    },
    [modelChoices],
  );

  useEffect(() => {
    let cancelled = false;
    try {
      fetch(`${API_BASE_URL}/providers/models`)
        .then((response) => (response.ok ? response.json() : null))
        .then((payload: ModelCataloguePayload | null) => {
          if (cancelled) return;
          const video = catalogueEntries(payload, "video");
          const image = catalogueEntries(payload, "image");
          if (video.length === 0 && image.length === 0) return;
          setModelChoices((current) => ({
            video: video.length > 0 ? video : current.video,
            image: image.length > 0 ? image : current.image,
          }));
        })
        .catch(() => undefined);
    } catch {
      // Keep the bundled fallback catalogue when the API is unreachable.
    }
    return () => {
      cancelled = true;
    };
  }, []);
  const [storyboard, setStoryboard] = useState<Storyboard | null>(null);
  const [storyboardEtag, setStoryboardEtag] = useState<string | null>(null);
  const [latestBuildId, setLatestBuildId] = useState<string | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [timeline, setTimeline] = useState<TimelinePayload | null>(null);
  const [timelineTitle, setTimelineTitle] = useState("AI Breakfast");
  const [timelineAssetId, setTimelineAssetId] = useState("");
  const [timelineMusicId, setTimelineMusicId] = useState(MUSIC_LIBRARY[0]?.id ?? "");
  const [timelineBusy, setTimelineBusy] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);
  const [timelineReview, setTimelineReview] = useState<TimelineReview | null>(null);
  const [timelineComments, setTimelineComments] = useState<TimelineComment[]>([]);
  const [timelineCommentText, setTimelineCommentText] = useState("");
  const [timelineReviewState, setTimelineReviewState] = useState<TimelineReviewState | null>(null);
  const [storyboardVersions, setStoryboardVersions] = useState<
    StoryboardVersion[]
  >([]);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [agentActivities, setAgentActivities] = useState<AgentActivity[]>([]);
  const [agentActivityRunId, setAgentActivityRunId] = useState<string | null>(
    null,
  );
  const [streamingMessageIds, setStreamingMessageIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [messageDraft, setMessageDraft] = useState("");
  const [selectedShotId, setSelectedShotId] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<CostEstimate | null>(null);
  const [shotDraft, setShotDraft] = useState<ShotDraft | null>(null);
  const [shotProgramText, setShotProgramText] = useState("");
  const [shotProgramError, setShotProgramError] = useState<string | null>(null);
  const [shotProgramBusy, setShotProgramBusy] = useState(false);
  const [shotProgramTemplates, setShotProgramTemplates] = useState<ShotProgramTemplate[]>([]);
  const [shotProgramTemplateId, setShotProgramTemplateId] = useState("");
  const [shotGenerationModel, setShotGenerationModel] = useState("project");
  const [shotPreference, setShotPreference] = useState<
    "budget" | "balanced" | "quality"
  >("balanced");
  const [shotRecommendation, setShotRecommendation] =
    useState<ModelRecommendation | null>(null);
  const [shotTaskType, setShotTaskType] = useState<
    "auto" | "reference" | "edit" | "extend"
  >("auto");
  const [shotAudioMode, setShotAudioMode] = useState<"auto" | "on" | "off">(
    "auto",
  );
  const [shotResolution, setShotResolution] = useState<
    "auto" | "720p" | "1080p" | "4k"
  >("auto");
  const [characterDraft, setCharacterDraft] = useState<CharacterDraft | null>(
    null,
  );
  const [characterGenerationModel, setCharacterGenerationModel] = useState<string>(
    FALLBACK_IMAGE_MODELS[0].id,
  );
  const [sceneDraft, setSceneDraft] = useState<SceneDraft | null>(null);
  const [sceneGenerationModel, setSceneGenerationModel] = useState<string>(
    FALLBACK_IMAGE_MODELS[0].id,
  );
  const [sceneEstimate, setSceneEstimate] = useState<CostEstimate | null>(null);
  const [characterEstimate, setCharacterEstimate] = useState<CostEstimate | null>(
    null,
  );
  const [status, setStatus] = useState<"loading" | "ready" | "missing">("loading");
  const [isWorking, setIsWorking] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [generationErrorOpen, setGenerationErrorOpen] = useState(false);
  const [generationErrorTarget, setGenerationErrorTarget] = useState<
    "shot" | "character" | "scene"
  >("shot");
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const [generationErrorMessage, setGenerationErrorMessage] = useState<string | null>(
    null,
  );
  const [backendErrorOpen, setBackendErrorOpen] = useState(false);
  const [backendErrorMessage, setBackendErrorMessage] = useState<string | null>(
    null,
  );
  const backendRetryRef = useRef<(() => void) | null>(null);
  const [activeJob, setActiveJob] = useState<GenerationJob | null>(null);
  const [visualReviewModels, setVisualReviewModels] = useState<
    VisualReviewModel[]
  >([]);
  const [visualReviewModel, setVisualReviewModel] = useState("");
  const [visualReviewMetrics, setVisualReviewMetrics] = useState<
    VisualReviewMetricKey[]
  >([
    "character_consistency",
    "style_consistency",
    "prompt_alignment",
    "temporal_stability",
  ]);
  const [visualReview, setVisualReview] = useState<VisualReview | null>(null);
  const [visualReviewError, setVisualReviewError] = useState<string | null>(null);
  const [isReviewing, setIsReviewing] = useState(false);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [selectedResourceAssets, setSelectedResourceAssets] = useState<
    Record<string, string>
  >({});
  const [exportedAssets, setExportedAssets] = useState<Asset[]>([]);
  const [exportCover, setExportCover] = useState<Asset | null>(null);
  const [shareLink, setShareLink] = useState<ShareLink | null>(null);
  const [collaborationLink, setCollaborationLink] =
    useState<ProjectCollaboration | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [shareEmail, setShareEmail] = useState("");
  const [sharePermission, setSharePermission] =
    useState<"view" | "edit">("view");
  const [shareCopied, setShareCopied] = useState(false);
  const [sharePermissionOpen, setSharePermissionOpen] = useState(false);
  const [publishAsset, setPublishAsset] = useState<Asset | null>(null);
  const [publishTitleDraft, setPublishTitleDraft] = useState("");
  const [publishPromptDraft, setPublishPromptDraft] = useState("");
  const [publishMessage, setPublishMessage] = useState<string | null>(null);
  const [deliveryAspectRatios, setDeliveryAspectRatios] = useState<
    Shot["aspect_ratio"][]
  >(["21:9", "16:9", "9:16", "1:1"]);
  const [deliverySoundtrackId, setDeliverySoundtrackId] = useState("");
  const [deliveryCaptions, setDeliveryCaptions] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [isSharing, setIsSharing] = useState(false);
  const [assetsPanelCollapsed, setAssetsPanelCollapsed] = useState(false);
  const [agentPanelCollapsed, setAgentPanelCollapsed] = useState(false);
  const [assetsPaneWidth, setAssetsPaneWidth] = useState<number | null>(null);
  const [agentPaneWidth, setAgentPaneWidth] = useState<number | null>(null);
  const [mobilePanel, setMobilePanel] = useState<
    "agent" | "canvas" | "inspector" | "assets" | "history"
  >("canvas");
  const [workspace, setWorkspace] = useState<WorkspaceData>({
    folders: [],
    recents: [],
  });
  const [workflow, setWorkflow] = useState<WorkflowState | null>(null);
  const [historyCollapsed, setHistoryCollapsed] = useState(false);
  const [openFolders, setOpenFolders] = useState<string[]>([]);
  const [selectedCanvas, setSelectedCanvas] = useState<CanvasSelection>({
    kind: "settings",
  });
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [renamingFolder, setRenamingFolder] = useState<WorkspaceFolder | null>(null);
  const [draggingThreadId, setDraggingThreadId] = useState<string | null>(null);
  const [customDecisionOpen, setCustomDecisionOpen] = useState(false);
  const [customDecision, setCustomDecision] = useState("");
  const [pendingDecision, setPendingDecision] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  function beginAssistantStream(message: Message) {
    setStreamingMessageIds((current) => {
      const next = new Set(current);
      next.add(message.id);
      return next;
    });
  }

  function finishAssistantStream(messageId: string) {
    setStreamingMessageIds((current) => {
      if (!current.has(messageId)) return current;
      const next = new Set(current);
      next.delete(messageId);
      return next;
    });
  }

  function entityWriteHeaders(prefix: string, revision: number): Record<string, string> {
    return {
      "Content-Type": "application/json",
      "If-Match": `${prefix}${revision}`,
    };
  }

  function storyboardWriteHeaders(): Record<string, string> {
    return {
      "Content-Type": "application/json",
      ...(storyboardEtag ? { "If-Match": storyboardEtag } : {}),
    };
  }

  function acceptStoryboardEtag(response: Response) {
    const etag = response.headers.get("ETag");
    if (etag) setStoryboardEtag(etag);
  }

  function showStoryboardConflict() {
    setActionError(
      locale.startsWith("zh")
        ? "这个分镜已在别处更新。请重新加载后再保存。"
        : "This storyboard changed elsewhere. Reload before saving.",
    );
  }

  useEffect(() => {
    let active = true;

    async function load() {
      try {
        const [
          projectResponse,
          storyboardResponse,
          messagesResponse,
          assetsResponse,
          workspaceResponse,
          workflowResponse,
          versionsResponse,
          buildsResponse,
        ] = await Promise.all([
          fetch(`${API_BASE_URL}/projects/${projectId}`, { credentials: "include" }),
          fetch(`${API_BASE_URL}/projects/${projectId}/storyboard`, {
            credentials: "include",
          }),
          fetch(`${API_BASE_URL}/projects/${projectId}/messages`, {
            credentials: "include",
          }),
          fetch(`${API_BASE_URL}/projects/${projectId}/assets`, {
            credentials: "include",
          }),
          optionalFetch(`${API_BASE_URL}/workspace`, { credentials: "include" }),
          optionalFetch(`${API_BASE_URL}/projects/${projectId}/workflow`, {
            credentials: "include",
          }),
          optionalFetch(`${API_BASE_URL}/projects/${projectId}/versions`, {
            credentials: "include",
          }),
          optionalFetch(`${API_BASE_URL}/projects/${projectId}/builds`, {
            credentials: "include",
          }),
        ]);
        if (!active) return;
        if (projectResponse.status === 404) {
          setStatus("missing");
          return;
        }
        if (!projectResponse.ok) {
          throw new Error("load-failed");
        }
        const nextProject = (await projectResponse.json()) as Project;
        setProject(nextProject);
        if (storyboardResponse.ok) {
          setStoryboardEtag(storyboardResponse.headers.get("ETag"));
          const nextStoryboard = (await storyboardResponse.json()) as Storyboard;
          setStoryboard(nextStoryboard);
          setSelectedShotId(nextStoryboard.shots[0]?.id ?? null);
          setSelectedCanvas(
            nextStoryboard.shots.length > 0
              ? { kind: "document", document: "outline" }
              : { kind: "settings" },
          );
        }
        let nextMessages: Message[] = [];
        if (messagesResponse.ok) {
          nextMessages = ((await messagesResponse.json()) as { items: Message[] }).items;
          setMessages(nextMessages);
        }
        if (assetsResponse.ok) {
          const nextAssets = ((await assetsResponse.json()) as { items: Asset[] })
            .items;
          setAssets(nextAssets);
          setExportedAssets(
            nextAssets.filter((asset) => asset.kind === "export"),
          );
          setExportCover(
            nextAssets.find((asset) => asset.kind === "cover") ?? null,
          );
        }
        if (workspaceResponse?.ok) {
          const nextWorkspace = (await workspaceResponse.json()) as WorkspaceData;
          setWorkspace(nextWorkspace);
          setOpenFolders(nextWorkspace.folders.map((folder) => folder.id));
        }
        if (workflowResponse?.ok) {
          setWorkflow((await workflowResponse.json()) as WorkflowState);
        }
        if (versionsResponse?.ok) {
          const versions = (
            (await versionsResponse.json()) as { items: StoryboardVersion[] }
          ).items;
          setStoryboardVersions(versions);
          setSavedAt(versions[0]?.created_at ?? null);
        }
        if (buildsResponse?.ok) {
          const builds = (
            (await buildsResponse.json()) as { items: Array<{ id: string }> }
          ).items;
          setLatestBuildId(builds[0]?.id ?? null);
        }
        const hashQuery = window.location.hash.split("?", 2)[1] ?? "";
        const shouldStart =
          new URLSearchParams(hashQuery).get("start") === "1" &&
          nextMessages.length === 0 &&
          Boolean(creativeBrief(nextProject.brief));
        if (shouldStart) {
          const runId = crypto.randomUUID();
          const turnResponse = await fetch(
            `${API_BASE_URL}/projects/${projectId}/messages`,
            {
              method: "POST",
              credentials: "include",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                content: creativeBrief(nextProject.brief),
                run_id: runId,
              }),
            },
          );
          if (turnResponse.ok) {
            const turn = (await turnResponse.json()) as AgentTurn;
            beginAssistantStream(turn.assistant_message);
            setMessages([turn.user_message, turn.assistant_message]);
            setStoryboard(turn.storyboard);
            setSelectedShotId(turn.storyboard.shots[0]?.id ?? null);
            setSelectedCanvas(
              turn.storyboard.shots.length > 0
                ? { kind: "document", document: "outline" }
                : { kind: "settings" },
            );
            if (turn.workflow) setWorkflow(turn.workflow);
            setAgentActivityRunId(runId);
            const activityResponse = await fetch(
              `${API_BASE_URL}/projects/${projectId}/agent-activity/${runId}`,
              { credentials: "include" },
            ).catch(() => null);
            if (activityResponse?.ok) {
              const activityPayload = (await activityResponse.json()) as {
                items: AgentActivity[];
              };
              setAgentActivities(activityPayload.items);
            }
            window.history.replaceState(
              null,
              "",
              `#conversation/${projectId}`,
            );
          }
        }
        setStatus("ready");
      } catch {
        if (active) setStatus("missing");
      }
    }

    void load();
    return () => {
      active = false;
    };
  }, [projectId]);

  useEffect(() => {
    if (!project) return;
    let active = true;
    fetch(`${API_BASE_URL}/projects/${project.id}/asset-selections`, {
      credentials: "include",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("selection-load-failed");
        return (await response.json()) as {
          items: Array<{
            resource_type: "shot" | "character" | "scene";
            resource_id: string;
            asset_id: string;
          }>;
        };
      })
      .then((payload) => {
        if (!active) return;
        setSelectedResourceAssets(
          Object.fromEntries(
            payload.items.map((item) => [
              `${item.resource_type}:${item.resource_id}`,
              item.asset_id,
            ]),
          ),
        );
      })
      .catch(() => {
        if (active) setSelectedResourceAssets({});
      });
    return () => {
      active = false;
    };
  }, [project]);

  useEffect(() => {
    if (!project || selectedCanvas.kind !== "asset") return;
    const asset = assets.find((item) => item.id === selectedCanvas.assetId);
    if (!asset || asset.kind !== "export") return;
    let active = true;
    fetch(`${API_BASE_URL}/projects/${project.id}/visual-review/models`, {
      credentials: "include",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error("visual-models-unavailable");
        return (await response.json()) as { items: VisualReviewModel[] };
      })
      .then((payload) => {
        if (!active) return;
        setVisualReviewModels(payload.items);
        setVisualReviewModel((current) => current || payload.items[0]?.id || "");
      })
      .catch(() => {
        if (active) setVisualReviewModels([]);
      });
    setVisualReview(null);
    setVisualReviewError(null);
    return () => {
      active = false;
    };
  }, [assets, project, selectedCanvas]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    if (window.matchMedia("(max-width: 1440px)").matches) {
      setAssetsPanelCollapsed(true);
      setAgentPanelCollapsed(true);
      setHistoryCollapsed(true);
    }
  }, []);

  useEffect(() => {
    if (selectedCanvas.kind !== "document") return;
    setAgentPanelCollapsed(true);
    setHistoryCollapsed(true);
  }, [selectedCanvas]);

  useEffect(() => {
    setHistoryCollapsed(
      window.localStorage.getItem("videoagent.workspace.history-collapsed") === "1",
    );
  }, []);

  useEffect(() => {
    window.localStorage.setItem(
      "videoagent.workspace.history-collapsed",
      historyCollapsed ? "1" : "0",
    );
  }, [historyCollapsed]);

  useEffect(() => {
    if (!generationNotice) return;
    const timer = window.setTimeout(() => setGenerationNotice(null), 4000);
    return () => window.clearTimeout(timer);
  }, [generationNotice]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView?.({ block: "end" });
  }, [agentActivities, messages, pendingDecision, workflow?.stage, workflow?.status]);

  useEffect(() => {
    if (!project || !agentActivityRunId || !isWorking) return;
    let active = true;
    let timer: number | undefined;

    async function poll() {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project?.id}/agent-activity/${agentActivityRunId}`,
        { credentials: "include" },
      ).catch(() => null);
      if (!active) return;
      if (response?.ok) {
        const payload = (await response.json()) as { items: AgentActivity[] };
        setAgentActivities(payload.items);
      }
      timer = window.setTimeout(() => void poll(), 350);
    }

    void poll();
    return () => {
      active = false;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [agentActivityRunId, isWorking, project]);

  useEffect(() => {
    if (!activeJob) return;
    let active = true;
    const timer = window.setInterval(async () => {
      const response = await fetch(`${API_BASE_URL}/jobs/${activeJob.id}`, {
        credentials: "include",
      }).catch(() => null);
      if (!active || !response?.ok) return;
      const job = (await response.json()) as GenerationJob;
      if (job.status === "succeeded") {
        setStoryboard((current) =>
          current
            ? {
                ...current,
                shots: current.shots.map((shot) =>
                  shot.id === job.shot_id ? { ...shot, status: "completed" } : shot,
                ),
              }
            : current,
        );
        setActiveJob(null);
        setGenerationNotice(generationSuccessText("shot"));
        void refreshAssets();
      } else if (["failed", "cancelled"].includes(job.status)) {
        setGenerationErrorTarget("shot");
        setGenerationErrorMessage(generationFailureText("shot"));
        setGenerationErrorOpen(true);
        setActiveJob(null);
      } else {
        setActiveJob(job);
      }
    }, 5_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeJob, t]);

  useEffect(() => {
    if (!generationErrorOpen && !backendErrorOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setGenerationErrorOpen(false);
        setBackendErrorOpen(false);
      }
    }
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [backendErrorOpen, generationErrorOpen]);

  function showBackendError(message: string, retry?: () => void) {
    setBackendErrorMessage(message);
    backendRetryRef.current = retry ?? null;
    setBackendErrorOpen(true);
  }

  function dismissBackendError() {
    setBackendErrorOpen(false);
    backendRetryRef.current = null;
  }

  function retryBackendRequest() {
    const retry = backendRetryRef.current;
    dismissBackendError();
    retry?.();
  }

  const selectedShot = useMemo(
    () => storyboard?.shots.find((shot) => shot.id === selectedShotId) ?? null,
    [selectedShotId, storyboard],
  );
  const canEdit = project?.access_permission !== "view";
  const selectedAsset =
    selectedCanvas.kind === "asset"
      ? assets.find((asset) => asset.id === selectedCanvas.assetId) ?? null
      : null;
  const canvasShot =
    selectedCanvas.kind === "shot"
      ? storyboard?.shots.find((shot) => shot.id === selectedCanvas.shotId) ?? null
      : null;
  const hasVisionObjects =
    (storyboard?.characters?.length ?? 0) > 0 &&
    (storyboard?.scenes?.length ?? 0) > 0;
  const selectedCharacter =
    selectedCanvas.kind === "character"
      ? storyboard?.characters?.find(
          (character) => character.id === selectedCanvas.characterId,
        ) ?? null
      : null;
  const selectedScene =
    selectedCanvas.kind === "scene"
      ? storyboard?.scenes?.find((scene) => scene.id === selectedCanvas.sceneId) ??
        null
      : null;

  useEffect(() => {
    if (!canvasShot) {
      setShotDraft(null);
      return;
    }
    setShotDraft({
      description: canvasShot.description,
      prompt_en: canvasShot.prompt_en,
      prompt_zh: canvasShot.prompt_zh,
      duration_seconds: canvasShot.duration_seconds,
      aspect_ratio: canvasShot.aspect_ratio,
      generation_mode: canvasShot.generation_mode,
    });
  }, [canvasShot]);

  useEffect(() => {
    setShotProgramText("");
    setShotProgramError(null);
  }, [canvasShot?.id]);


  useEffect(() => {
    if (!selectedCharacter) {
      setCharacterDraft(null);
      return;
    }
    setCharacterDraft({
      name: selectedCharacter.name,
      description: selectedCharacter.description,
      prompt_en: selectedCharacter.prompt_en,
      prompt_zh: selectedCharacter.prompt_zh,
    });
  }, [selectedCharacter]);

  useEffect(() => {
    if (!selectedScene) {
      setSceneDraft(null);
      return;
    }
    setSceneDraft({
      name: selectedScene.name,
      description: selectedScene.description,
      location: selectedScene.location,
      prompt_en: selectedScene.prompt_en,
      prompt_zh: selectedScene.prompt_zh,
    });
  }, [selectedScene]);

  function formatSavedTime(value: string) {
    return new Intl.DateTimeFormat(locale.startsWith("zh") ? "zh-CN" : "en-US", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  }

  async function saveStoryboardVersion() {
    if (!project || !storyboard || isSavingVersion) return;
    setIsSavingVersion(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/versions`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ label: "Manual save" }),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message || "version-save-failed");
      }
      const version = (await response.json()) as StoryboardVersion;
      setStoryboardVersions((current) => [version, ...current]);
      setSavedAt(version.created_at);
      setActionError(null);
    } catch (error) {
      showBackendError(
        error instanceof Error && error.message !== "version-save-failed"
          ? error.message
          : locale.startsWith("zh")
            ? "故事板版本保存失败。"
            : "The storyboard version could not be saved.",
        () => void saveStoryboardVersion(),
      );
    } finally {
      setIsSavingVersion(false);
    }
  }

  async function restoreStoryboardVersion(version: StoryboardVersion) {
    if (
      !project ||
      !window.confirm(
        `${copy.restoreConfirm}\n\nv${version.revision} · ${version.label}`,
      )
    ) {
      return;
    }
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/versions/${version.id}/restore`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message || "version-restore-failed");
      }
      const restored = (await response.json()) as Storyboard;
      setStoryboard(restored);
      setSelectedShotId(restored.shots[0]?.id ?? null);
      setSelectedCanvas(
        restored.shots.length > 0
          ? { kind: "document", document: "outline" }
          : { kind: "settings" },
      );
      setSavedAt(null);
      await refreshAssets();
      setActionError(null);
    } catch (error) {
      showBackendError(
        error instanceof Error && error.message !== "version-restore-failed"
          ? error.message
          : locale.startsWith("zh")
            ? "故事板版本回滚失败。"
            : "The storyboard version could not be restored.",
        () => void restoreStoryboardVersion(version),
      );
    }
  }

  async function refreshWorkspace() {
    const response = await fetch(`${API_BASE_URL}/workspace`, {
      credentials: "include",
    }).catch(() => null);
    if (response?.ok) {
      setWorkspace((await response.json()) as WorkspaceData);
    }
  }

  async function refreshAssets() {
    if (!project) return;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/assets`,
      { credentials: "include" },
    ).catch(() => null);
    if (response?.ok) {
      const nextAssets = ((await response.json()) as { items: Asset[] }).items;
      setAssets(nextAssets);
      setExportedAssets(
        nextAssets.filter((asset) => asset.kind === "export"),
      );
      setExportCover(
        nextAssets.find((asset) => asset.kind === "cover") ?? null,
      );
    }
  }

  function beginAgentRun() {
    const runId = crypto.randomUUID();
    setAgentActivities([]);
    setAgentActivityRunId(runId);
    return runId;
  }

  async function settleAgentRun(runId: string) {
    if (!project) return;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/agent-activity/${runId}`,
      { credentials: "include" },
    ).catch(() => null);
    if (!response?.ok) return;
    const payload = (await response.json()) as { items: AgentActivity[] };
    setAgentActivities(payload.items);
  }

  function replaceShot(updated: Shot) {
    setStoryboard((current) =>
      current
        ? {
            ...current,
            shots: current.shots.map((shot) =>
              shot.id === updated.id ? updated : shot,
            ),
          }
        : current,
    );
  }

  function replaceCharacter(updated: Character) {
    setStoryboard((current) =>
      current
        ? {
            ...current,
            characters: current.characters.map((character) =>
              character.id === updated.id ? updated : character,
            ),
          }
        : current,
    );
  }

  function replaceScene(updated: Scene) {
    setStoryboard((current) =>
      current
        ? {
            ...current,
            scenes: current.scenes.map((scene) =>
              scene.id === updated.id ? updated : scene,
            ),
          }
        : current,
    );
  }

  async function loadShotProgramTemplates() {
    if (!project) return;
    try {
      const response = await fetch(`${API_BASE_URL}/shot-program-templates`, {
        credentials: "include",
      });
      if (!response.ok) return;
      const payload = (await response.json()) as ShotProgramTemplate[];
      setShotProgramTemplates(payload);
      setShotProgramTemplateId((current) => current || payload[0]?.id || "");
    } catch {
      // The DSL editor still works without templates.
    }
  }

  async function loadShotProgram(shot: Shot) {
    if (!project) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/storyboard/shots/${shot.id}/program`,
        { credentials: "include" },
      );
      if (response.status === 404) {
        setShotProgramText("");
        setShotProgramError(null);
        return;
      }
      if (!response.ok) throw new Error("program-load-failed");
      const payload = (await response.json()) as { program: unknown };
      setShotProgramText(JSON.stringify(payload.program, null, 2));
      setShotProgramError(null);
    } catch {
      setShotProgramError("Visual program could not be loaded.");
    }
  }

  async function saveShotProgram(shot: Shot): Promise<boolean> {
    if (!project || !shotProgramText?.trim()) return false;
    setShotProgramBusy(true);
    setShotProgramError(null);
    try {
      const parsed = JSON.parse(shotProgramText) as unknown;
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/storyboard/shots/${shot.id}/program`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(parsed),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message ?? "program-save-failed");
      }
      const payload = (await response.json()) as { program: unknown };
      setShotProgramText(JSON.stringify(payload.program, null, 2));
      return true;
    } catch (error) {
      setShotProgramError(error instanceof Error ? error.message : "Invalid visual program.");
      return false;
    } finally {
      setShotProgramBusy(false);
    }
  }

  async function previewShotProgram(shot: Shot) {
    const saved = await saveShotProgram(shot);
    if (!saved || !project) return;
    setShotProgramBusy(true);
    setShotProgramError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/storyboard/shots/${shot.id}/program/control-preview`,
        { method: "POST", credentials: "include" },
      );
      if (!response.ok) throw new Error("control-preview-failed");
      const payload = (await response.json()) as { content_url: string };
      window.open(new URL(payload.content_url, API_BASE_URL).toString(), "_blank", "noopener,noreferrer");
    } catch {
      setShotProgramError("Control preview could not be created.");
    } finally {
      setShotProgramBusy(false);
    }
  }

  async function saveShotDraft(
    shot: Shot,
    draft: ShotDraft | null = shotDraft,
  ): Promise<Shot | null> {
    if (!project || !draft) return null;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/storyboard/shots/${shot.id}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: entityWriteHeaders("s", shot.revision),
        body: JSON.stringify(draft),
      },
    ).catch(() => null);
    if (response?.status === 409) {
      showStoryboardConflict();
      return null;
    }
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh")
          ? "镜头修改保存失败。"
          : "Shot changes could not be saved.",
      );
      return null;
    }
    acceptStoryboardEtag(response);
    const updated = (await response.json()) as Shot;
    replaceShot(updated);
    return updated;
  }

  async function loadTimelineReviewState() {
    if (!project) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/review-state`,
        { credentials: "include" },
      );
      if (response.ok) {
        setTimelineReviewState((await response.json()) as TimelineReviewState);
      }
    } catch {
      // Review state is non-fatal until publication.
    }
  }

  async function setTimelineReviewStatus(status: TimelineReviewState["status"]) {
    if (!project) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/review-state`,
        {
          method: "PUT",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, note: "" }),
        },
      );
      if (!response.ok) throw new Error("review-state-failed");
      setTimelineReviewState((await response.json()) as TimelineReviewState);
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "审查状态更新失败。" : "Review state could not be updated.",
      );
    }
  }

  async function loadTimelineComments() {
    if (!project) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/comments`,
        { credentials: "include" },
      );
      if (response.ok) {
        setTimelineComments((await response.json()) as TimelineComment[]);
      }
    } catch {
      // Comments are non-fatal to timeline editing.
    }
  }

  async function addTimelineComment() {
    if (!project || !timelineCommentText.trim()) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/comments`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: timelineCommentText.trim() }),
        },
      );
      if (!response.ok) throw new Error("comment-failed");
      const comment = (await response.json()) as TimelineComment;
      setTimelineComments((current) => [...current, comment]);
      setTimelineCommentText("");
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "评论添加失败。" : "The comment could not be added.",
      );
    }
  }

  async function resolveTimelineComment(commentId: string) {
    if (!project) return;
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/comments/${commentId}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ resolved: true }),
        },
      );
      if (!response.ok) throw new Error("comment-resolve-failed");
      const updated = (await response.json()) as TimelineComment;
      setTimelineComments((current) =>
        current.map((item) => (item.id === updated.id ? updated : item)),
      );
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "评论更新失败。" : "The comment could not be updated.",
      );
    }
  }

  async function openTimeline() {
    if (!project) return;
    setTimelineOpen(true);
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/timeline`, {
        credentials: "include",
      });
      if (!response.ok) throw new Error("timeline-load-failed");
      setTimeline((await response.json()) as TimelinePayload);
      void loadTimelineComments();
      void loadTimelineReviewState();
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "时间线加载失败。" : "The timeline could not be loaded.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function saveTimelineSpec(spec: TimelinePayload["spec"]) {
    if (!project || !timeline || timelineBusy) return;
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/timeline`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec,
          expected_version: timeline.version,
        }),
      });
      if (response.status === 409) {
        const refreshed = await fetch(
          `${API_BASE_URL}/projects/${project.id}/timeline`,
          { credentials: "include" },
        );
        if (refreshed.ok) {
          setTimeline((await refreshed.json()) as TimelinePayload);
        }
        setTimelineError(
          locale.startsWith("zh")
            ? "其他协作者已修改时间线，已重新加载，请重试。"
            : "Another editor changed the timeline. It was reloaded; please retry.",
        );
        return;
      }
      if (!response.ok) throw new Error("timeline-save-failed");
      setTimeline((await response.json()) as TimelinePayload);
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "时间线保存失败。" : "The timeline could not be saved.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  function reflowTimelineTrack(track: TimelineTrack) {
    let cursor = 0;
    for (const clip of [...track.clips].sort((a, b) => a.start - b.start)) {
      clip.start = cursor;
      cursor += clip.duration;
    }
    track.clips.sort((a, b) => a.start - b.start);
  }

  async function moveTimelineClip(trackId: string, clipId: string, direction: -1 | 1) {
    if (!timeline || timelineBusy) return;
    const spec = structuredClone(timeline.spec);
    const track = spec.tracks.find((item) => item.id === trackId);
    if (!track) return;
    track.clips.sort((a, b) => a.start - b.start);
    const index = track.clips.findIndex((clip) => clip.id === clipId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= track.clips.length) return;
    [track.clips[index], track.clips[next]] = [track.clips[next], track.clips[index]];
    reflowTimelineTrack(track);
    await saveTimelineSpec(spec);
  }

  async function trimTimelineClip(trackId: string, clipId: string, delta: number) {
    if (!timeline || timelineBusy) return;
    const spec = structuredClone(timeline.spec);
    const track = spec.tracks.find((item) => item.id === trackId);
    const clip = track?.clips.find((item) => item.id === clipId);
    if (!track || !clip) return;
    clip.duration = Math.max(0.1, Math.round((clip.duration + delta) * 10) / 10);
    if (track.type === "video") reflowTimelineTrack(track);
    await saveTimelineSpec(spec);
  }

  function timelineTrack(spec: TimelinePayload["spec"], type: "video" | "overlay" | "audio") {
    return spec.tracks.find((track) => track.type === type);
  }

  async function addTimelineAsset() {
    if (!timeline || timelineBusy) return;
    const asset = assets.find((item) => item.id === timelineAssetId);
    if (!asset) return;
    const spec = structuredClone(timeline.spec);
    if (asset.content_type.startsWith("image/")) {
      const track = timelineTrack(spec, "overlay") ?? {
        id: "overlay-images",
        type: "overlay" as const,
        clips: [],
      };
      if (!spec.tracks.includes(track)) spec.tracks.push(track);
      track.clips.push({
        id: `image-${Date.now()}`,
        start: 0,
        duration: 3,
        source: { type: "asset", asset_id: asset.id },
        transform: { x: 24, y: 24, width: 240, height: null, opacity: 1 },
      });
    } else if (asset.content_type.startsWith("audio/")) {
      const track = timelineTrack(spec, "audio") ?? {
        id: "audio-main",
        type: "audio" as const,
        clips: [],
      };
      if (!spec.tracks.includes(track)) spec.tracks.push(track);
      track.clips.push({
        id: `audio-${Date.now()}`,
        start: 0,
        duration: 3,
        source: { type: "asset", asset_id: asset.id },
        gain_db: -6,
      });
    } else if (asset.content_type.startsWith("video/")) {
      const track = timelineTrack(spec, "video");
      if (!track) return;
      track.clips.push({
        id: `video-${Date.now()}`,
        start: track.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0),
        duration: 3,
        source: { type: "asset", asset_id: asset.id },
      });
      reflowTimelineTrack(track);
    }
    await saveTimelineSpec(spec);
  }

  async function addTimelineMusic() {
    if (!timeline || timelineBusy || !timelineMusicId) return;
    const spec = structuredClone(timeline.spec);
    const track = timelineTrack(spec, "audio") ?? {
      id: "audio-main",
      type: "audio" as const,
      clips: [],
    };
    if (!spec.tracks.includes(track)) spec.tracks.push(track);
    track.clips.push({
      id: `music-${Date.now()}`,
      start: 0,
      duration: 3,
      source: { type: "music", track_id: timelineMusicId },
      gain_db: -18,
    });
    await saveTimelineSpec(spec);
  }

  async function addTimelineTitle() {
    if (!project || !timeline || timelineBusy) return;
    const title = timelineTitle.trim();
    if (!title) return;
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const spec = structuredClone(timeline.spec);
      let overlay = spec.tracks.find((track) => track.type === "overlay");
      if (!overlay) {
        overlay = { id: "overlay-text", type: "overlay", clips: [] };
        spec.tracks.push(overlay);
      }
      overlay.clips.push({
        id: `title-${Date.now()}`,
        start: 0,
        duration: 3,
        source: { type: "text", text: title },
      });
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/timeline`, {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          spec,
          expected_version: timeline.version,
        }),
      });
      if (!response.ok) throw new Error("timeline-save-failed");
      setTimeline((await response.json()) as TimelinePayload);
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "标题添加失败。" : "The title could not be added.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function previewTimeline() {
    if (!project || timelineBusy) return;
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/timeline/preview`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) throw new Error("timeline-preview-failed");
      const result = (await response.json()) as { content_url: string };
      window.open(new URL(result.content_url, API_BASE_URL).toString(), "_blank", "noopener,noreferrer");
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "预览生成失败。" : "The preview could not be created.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function regenerateTimelineClip(clipId: string) {
    if (!project || timelineBusy) return;
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/clips/${encodeURIComponent(clipId)}/regenerate`,
        { method: "POST", credentials: "include" },
      );
      if (!response.ok) throw new Error("timeline-clip-regenerate-failed");
      const result = (await response.json()) as { content_url: string };
      window.open(new URL(result.content_url, API_BASE_URL).toString(), "_blank", "noopener,noreferrer");
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "片段重建失败。" : "The clip could not be regenerated.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function renderTimeline() {
    if (!project || timelineBusy) return;
    setTimelineBusy(true);
    setTimelineError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/timeline/render`, {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) throw new Error("timeline-render-failed");
      const result = (await response.json()) as { content_url: string };
      window.open(new URL(result.content_url, API_BASE_URL).toString(), "_blank", "noopener,noreferrer");
      const reviewResponse = await fetch(
        `${API_BASE_URL}/projects/${project.id}/timeline/review`,
        { method: "POST", credentials: "include" },
      );
      if (reviewResponse.ok) {
        setTimelineReview((await reviewResponse.json()) as TimelineReview);
      }
    } catch {
      setTimelineError(
        locale.startsWith("zh") ? "时间线渲染失败。" : "The timeline could not be rendered.",
      );
    } finally {
      setTimelineBusy(false);
    }
  }

  async function runBuild() {
    if (!project || isWorking || !canEdit) return;
    if (
      !window.confirm(
        locale.startsWith("zh")
          ? "开始构建会调用视频模型，可能消耗积分。继续？"
          : "Building may call the video model and consume credits. Continue?",
      )
    ) {
      return;
    }
    setIsWorking(true);
    setActionError(null);
    try {
      const created = await fetch(`${API_BASE_URL}/projects/${project.id}/builds`, {
        method: "POST",
        credentials: "include",
      });
      if (!created.ok) throw new Error("build-create-failed");
      const build = (await created.json()) as { id: string };
      const executed = await fetch(
        `${API_BASE_URL}/projects/${project.id}/builds/${build.id}/execute`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ approved: true }),
        },
      );
      if (!executed.ok) throw new Error("build-execute-failed");
      setLatestBuildId(build.id);
      window.open(
        `${API_BASE_URL}/projects/${project.id}/builds/${build.id}/preview`,
        "_blank",
        "noopener,noreferrer",
      );
    } catch {
      setActionError(
        locale.startsWith("zh")
          ? "构建启动失败。"
          : "The build could not be started.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function useChloeLin() {
    if (!project || isWorking || !canEdit) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/characters/from-template`,
        { method: "POST", credentials: "include" },
      );
      if (!response.ok) throw new Error("internal-character-failed");
      const payload = (await response.json()) as InternalCharacterApply;
      setStoryboard(payload.storyboard);
      setAssets((current) => [...payload.assets, ...current]);
      setCharacterDraft({
        name: payload.character.name,
        description: payload.character.description,
        prompt_en: payload.character.prompt_en,
        prompt_zh: payload.character.prompt_zh,
      });
      setSelectedCanvas({
        kind: "character",
        characterId: payload.character.id,
      });
      setMobilePanel("canvas");
    } catch {
      setActionError(
        locale.startsWith("zh")
          ? "Chloe Lin 加载失败。"
          : "Chloe Lin could not be loaded.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function saveCharacterDraft(
    character: Character,
  ): Promise<Character | null> {
    if (!project || !characterDraft) return null;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/storyboard/characters/${character.id}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: entityWriteHeaders("c", character.revision),
        body: JSON.stringify(characterDraft),
      },
    ).catch(() => null);
    if (response?.status === 409) {
      showStoryboardConflict();
      return null;
    }
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh")
          ? "角色修改保存失败。"
          : "Character changes could not be saved.",
      );
      return null;
    }
    acceptStoryboardEtag(response);
    const updated = (await response.json()) as Character;
    replaceCharacter(updated);
    return updated;
  }

  async function saveSceneDraft(scene: Scene): Promise<Scene | null> {
    if (!project || !sceneDraft) return null;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/storyboard/scenes/${scene.id}`,
      {
        method: "PATCH",
        credentials: "include",
        headers: entityWriteHeaders("sc", scene.revision),
        body: JSON.stringify(sceneDraft),
      },
    ).catch(() => null);
    if (response?.status === 409) {
      showStoryboardConflict();
      return null;
    }
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh")
          ? "场地修改保存失败。"
          : "Scene changes could not be saved.",
      );
      return null;
    }
    acceptStoryboardEtag(response);
    const updated = (await response.json()) as Scene;
    replaceScene(updated);
    return updated;
  }

  async function saveProjectBrief(brief: string) {
    if (!project) return;
    const productionSettings =
      project.brief.match(/\n+\s*Production settings:[\s\S]*/i)?.[0] ?? "";
    const response = await fetch(`${API_BASE_URL}/projects/${project.id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: `${brief.trim()}${productionSettings}`,
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh") ? "创作方向保存失败。" : "Direction could not be saved.",
      );
      return;
    }
    setProject((await response.json()) as Project);
  }

  async function saveProjectSettings(entries: Array<{ label: string; value: string }>) {
    if (!project || entries.length === 0) return;
    const response = await fetch(`${API_BASE_URL}/projects/${project.id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        brief: `${creativeBrief(project.brief)}\n\nProduction settings: ${entries
          .map((entry) => entry.value.trim())
          .filter(Boolean)
          .join(" · ")}`,
      }),
    }).catch(() => null);
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh") ? "设定保存失败。" : "Settings could not be saved.",
      );
      return;
    }
    setProject((await response.json()) as Project);
  }

  function referencedAsset(
    prompt: string,
    contentPrefix: string,
  ): Asset | null {
    return referencedAssets(prompt, contentPrefix)[0] ?? null;
  }

  function referencedAssets(
    prompt: string,
    contentPrefix?: string,
  ): Asset[] {
    return assets
      .filter(
        (asset) =>
          (!contentPrefix || asset.content_type.startsWith(contentPrefix)) &&
          prompt.includes(`@${asset.id}`),
      )
      .sort(
        (left, right) =>
          prompt.indexOf(`@${left.id}`) - prompt.indexOf(`@${right.id}`),
      );
  }

  async function setSelectedAsset(
    resourceType: "shot" | "character" | "scene",
    resourceId: string,
    assetId: string | null,
  ) {
    if (!project) return;
    const response = await fetch(
      `${API_BASE_URL}/projects/${project.id}/asset-selections`,
      {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resource_type: resourceType,
          resource_id: resourceId,
          asset_id: assetId,
        }),
      },
    ).catch(() => null);
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh")
          ? "选中结果更新失败。"
          : "The selected result could not be updated.",
      );
      return;
    }
    setSelectedResourceAssets((current) => {
      const next = { ...current };
      const key = `${resourceType}:${resourceId}`;
      if (assetId) next[key] = assetId;
      else delete next[key];
      return next;
    });
  }

  async function deleteProjectAsset(asset: Asset) {
    if (
      !project ||
      !window.confirm(
        locale.startsWith("zh")
          ? `删除 ${asset.filename}？`
          : `Delete ${asset.filename}?`,
      )
    ) {
      return;
    }
    const response = await fetch(`${API_BASE_URL}/assets/${asset.id}`, {
      method: "DELETE",
      credentials: "include",
    }).catch(() => null);
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh") ? "资产删除失败。" : "The asset could not be deleted.",
      );
      return;
    }
    setAssets((current) => current.filter((item) => item.id !== asset.id));
    setSelectedResourceAssets((current) =>
      Object.fromEntries(
        Object.entries(current).filter(([, assetId]) => assetId !== asset.id),
      ),
    );
  }

  async function renameProjectAsset(asset: Asset, filename: string) {
    const response = await fetch(`${API_BASE_URL}/assets/${asset.id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename }),
    }).catch(() => null);
    if (!response?.ok) {
      setActionError(
        locale.startsWith("zh")
          ? "资产名称保存失败。"
          : "The asset name could not be saved.",
      );
      return;
    }
    const updated = (await response.json()) as Asset;
    setAssets((current) =>
      current.map((item) => (item.id === updated.id ? updated : item)),
    );
  }

  async function saveFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = folderName.trim();
    if (!name) return;
    const isRename = Boolean(renamingFolder);
    const response = await fetch(
      isRename
        ? `${API_BASE_URL}/workspace/folders/${renamingFolder?.id}`
        : `${API_BASE_URL}/workspace/folders`,
      {
        method: isRename ? "PATCH" : "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      },
    ).catch(() => null);
    if (!response?.ok) {
      setActionError(t("folderError"));
      return;
    }
    const folder = (await response.json()) as WorkspaceFolder;
    if (!isRename) {
      setOpenFolders((current) => [...current, folder.id]);
    }
    setFolderName("");
    setRenamingFolder(null);
    setFolderDialogOpen(false);
    await refreshWorkspace();
  }

  async function deleteFolder(folder: WorkspaceFolder) {
    if (!window.confirm(t("deleteFolderConfirm"))) return;
    const response = await fetch(
      `${API_BASE_URL}/workspace/folders/${folder.id}`,
      {
        method: "DELETE",
        credentials: "include",
      },
    ).catch(() => null);
    if (!response?.ok) {
      setActionError(t("folderError"));
      return;
    }
    await refreshWorkspace();
  }

  async function moveThread(projectId: string, folderId: string | null) {
    const response = await fetch(
      `${API_BASE_URL}/workspace/threads/${projectId}/folder`,
      {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder_id: folderId }),
      },
    ).catch(() => null);
    if (!response?.ok) {
      setActionError(t("folderError"));
      return;
    }
    setDraggingThreadId(null);
    await refreshWorkspace();
  }

  function beginThreadDrag(event: DragEvent<HTMLElement>, threadId: string) {
    setDraggingThreadId(threadId);
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", threadId);
  }

  function dropThread(event: DragEvent<HTMLElement>, folderId: string | null) {
    event.preventDefault();
    const projectId = event.dataTransfer.getData("text/plain") || draggingThreadId;
    if (projectId) void moveThread(projectId, folderId);
  }

  function beginPaneResize(
    kind: "assets" | "agent",
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    event.preventDefault();
    const pane = event.currentTarget.parentElement;
    if (!pane) return;
    const startX = event.clientX;
    const startWidth = pane.getBoundingClientRect().width;
    const move = (moveEvent: PointerEvent) => {
      const delta =
        kind === "assets"
          ? moveEvent.clientX - startX
          : startX - moveEvent.clientX;
      const next = Math.max(
        220,
        Math.min(window.innerWidth * 0.32, startWidth + delta),
      );
      if (kind === "assets") setAssetsPaneWidth(next);
      else setAgentPaneWidth(next);
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop, { once: true });
  }

  async function decideWorkflow(
    choice: "approve" | "refine" | "custom",
    instruction?: string,
  ) {
    if (!project || isWorking) return;
    if (choice === "custom" && !instruction?.trim()) return;
    const runId = beginAgentRun();
    setIsWorking(true);
    setPendingDecision(
      locale.startsWith("zh")
        ? "视频小秘正在整理当前阶段……"
        : "VideoAgent is refining this stage…",
    );
    setActionError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/workflow/decision`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ choice, instruction, run_id: runId }),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message || "workflow-decision-failed");
      }
      const decision = (await response.json()) as WorkflowDecisionResponse;
      beginAssistantStream(decision.assistant_message);
      setMessages((current) => [
        ...current,
        decision.user_message,
        decision.assistant_message,
      ]);
      setStoryboard(decision.storyboard);
      setSelectedShotId(decision.storyboard.shots[0]?.id ?? null);
      setWorkflow(decision.workflow);
      setSelectedCanvas(
        decision.storyboard.shots.length > 0
          ? { kind: "document", document: "outline" }
          : { kind: "settings" },
      );
      setCustomDecision("");
      setCustomDecisionOpen(false);
      await settleAgentRun(runId);
      await refreshWorkspace();
    } catch (error) {
      const message =
        error instanceof Error && error.message !== "workflow-decision-failed"
          ? error.message
          : t("decisionError");
      showBackendError(message, () =>
        void decideWorkflow(choice, instruction),
      );
    } finally {
      setIsWorking(false);
      setPendingDecision(null);
    }
  }

  async function createStarterStoryboard() {
    if (!project) return;
    setIsWorking(true);
    setActionError(null);
    const description = creativeBrief(project.brief) || project.title;

    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/storyboard`, {
        method: "PUT",
        credentials: "include",
        headers: storyboardWriteHeaders(),
        body: JSON.stringify({
          shots: [
            {
              description,
              prompt_en: description,
              prompt_zh: locale.startsWith("zh") ? description : null,
              duration_seconds: 5,
              aspect_ratio: "16:9",
              generation_mode: "text_to_video",
            },
          ],
        }),
      });
      if (response.status === 409) {
        showStoryboardConflict();
        return;
      }
      if (!response.ok) throw new Error("create-storyboard-failed");
      acceptStoryboardEtag(response);
      const nextStoryboard = (await response.json()) as Storyboard;
      setStoryboard(nextStoryboard);
      setSelectedShotId(nextStoryboard.shots[0]?.id ?? null);
      setMobilePanel("inspector");
    } catch {
      setActionError(t("planFirst"));
    } finally {
      setIsWorking(false);
    }
  }

  async function sendMessage(contentOverride?: string) {
    const content = (contentOverride ?? messageDraft).trim();
    if (!project || !content || isWorking) return;
    const runId = beginAgentRun();
    const optimisticMessageId = `pending-${runId}`;
    setIsWorking(true);
    setPendingDecision(t("thinkingMessage"));
    setActionError(null);
    setMessages((current) => [
      ...current,
      {
        id: optimisticMessageId,
        role: "user",
        content,
        created_at: new Date().toISOString(),
      },
    ]);
    setMessageDraft("");
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/messages`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, run_id: runId }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(body?.error?.message || "agent-message-failed");
      }
      const turn = (await response.json()) as AgentTurn;
      beginAssistantStream(turn.assistant_message);
      setMessages((current) => [
        ...current.filter((message) => message.id !== optimisticMessageId),
        turn.user_message,
        turn.assistant_message,
      ]);
      setStoryboard(turn.storyboard);
      if (turn.workflow) setWorkflow(turn.workflow);
      setSelectedShotId(turn.storyboard.shots[0]?.id ?? null);
      if (turn.assistant_message.metadata?.action !== "render_final_cut") {
        setSelectedCanvas(
          turn.storyboard.shots.length > 0
            ? { kind: "document", document: "outline" }
            : { kind: "settings" },
        );
      }
      setEstimate(null);
      setMobilePanel("canvas");
      await refreshAssets();
      await settleAgentRun(runId);
      await refreshWorkspace();
    } catch (error) {
      setMessages((current) =>
        current.filter((message) => message.id !== optimisticMessageId),
      );
      const message =
        error instanceof Error && error.message !== "agent-message-failed"
          ? error.message
          : t("agentIntro");
      showBackendError(message, () => void sendMessage(content));
    } finally {
      setIsWorking(false);
      setPendingDecision(null);
    }
  }

  function shotModelRoute() {
    if (shotGenerationModel === "auto") {
      if (!shotRecommendation || shotRecommendation.provider === "mock") {
        return {};
      }
      return {
        provider: shotRecommendation.provider as "kling" | "pippit" | "wanx",
        model: shotRecommendation.model,
      };
    }
    return selectedModelRoute(shotGenerationModel);
  }

  useEffect(() => {
    const shot = canvasShot ?? selectedShot;
    if (shotGenerationModel !== "auto" || !shot) {
      setShotRecommendation(null);
      return;
    }
    let cancelled = false;
    const prompt = shotDraft?.prompt_en ?? shot.prompt_en ?? "";
    const referenceCount = referencedAssets(prompt).filter((asset) =>
      asset.content_type.startsWith("image/"),
    ).length;
    fetch(`${API_BASE_URL}/shots/${shot.id}/model-recommendation`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        generation_mode: shotDraft?.generation_mode ?? shot.generation_mode,
        duration_seconds: shotDraft?.duration_seconds ?? shot.duration_seconds,
        aspect_ratio: shotDraft?.aspect_ratio ?? shot.aspect_ratio,
        reference_image_count: referenceCount,
        audio_enabled: shotAudioMode === "on",
        preference: shotPreference,
      }),
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload: { recommended?: ModelRecommendation } | null) => {
        if (!cancelled) setShotRecommendation(payload?.recommended ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [
    shotGenerationModel,
    shotPreference,
    shotAudioMode,
    shotDraft?.duration_seconds,
    shotDraft?.aspect_ratio,
    shotDraft?.generation_mode,
    shotDraft?.prompt_en,
    canvasShot?.id,
    selectedShot?.id,
  ]);

  async function estimateShot() {
    const shot = canvasShot ?? selectedShot;
    if (!shot) {
      showBackendError(t("noShot"));
      return;
    }
    if (!hasVisionObjects) {
      showBackendError(t("visionObjectsRequired"));
      return;
    }
    setIsWorking(true);
    setActionError(null);
    try {
      const savedShot = await saveShotDraft(shot);
      if (!savedShot) return;
      const response = await fetch(`${API_BASE_URL}/shots/${shot.id}/estimate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(shotModelRoute()),
      });
      if (!response.ok) throw new Error("estimate-failed");
      setEstimate(parseCostEstimate(await response.json()));
    } catch (error) {
      showBackendError(
        error instanceof Error && error.message !== "estimate-failed"
          ? error.message
          : t("estimateError"),
        () => void estimateShot(),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function submitGeneration(
    shot: Shot,
    prompt: string = shot.prompt_en,
  ) {
    const references = referencedAssets(prompt).slice(0, 15);
    const reference = references.find((asset) =>
      asset.content_type.startsWith("image/"),
    );
    const shotText = `${prompt} ${shot.description}`.toLowerCase();
    const associatedIds = [
      ...(storyboard?.characters ?? [])
        .filter(
          (entry) =>
            (storyboard?.characters.length ?? 0) === 1 ||
            (entry.name && shotText.includes(entry.name.toLowerCase())),
        )
        .map((entry) => selectedResourceAssets[`character:${entry.id}`]),
      ...(storyboard?.scenes ?? [])
        .filter(
          (entry) =>
            (storyboard?.scenes.length ?? 0) === 1 ||
            (entry.name && shotText.includes(entry.name.toLowerCase())) ||
            (entry.location &&
              shotText.includes(entry.location.toLowerCase())),
        )
        .map((entry) => selectedResourceAssets[`scene:${entry.id}`]),
    ].filter((id): id is string => Boolean(id));
    const referenceIds = Array.from(
      new Set([...associatedIds, ...references.map((asset) => asset.id)]),
    );
    const response = await fetch(`${API_BASE_URL}/shots/${shot.id}/generate`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
        "Idempotency-Key": crypto.randomUUID(),
      },
      body: JSON.stringify({
        approved: true,
        generation_mode:
          referenceIds.length > 0 ? "image_to_video" : "text_to_video",
        reference_asset_id: reference?.id ?? referenceIds[0] ?? null,
        reference_asset_ids: referenceIds,
        task_type:
          shotTaskType === "auto"
            ? taskTypeForBrief(project?.brief ?? "")
            : shotTaskType,
        audio_enabled:
          shotAudioMode === "auto" ? null : shotAudioMode === "on",
        resolution: shotResolution === "auto" ? null : shotResolution,
        ...shotModelRoute(),
      }),
    });
    if (!response.ok) {
      const body = (await response.json().catch(() => null)) as
        | { error?: { message?: string }; detail?: unknown }
        | null;
      const detail = typeof body?.detail === "string" ? body.detail : "";
      throw new Error(
        body?.error?.message || detail || `HTTP ${response.status}`,
      );
    }
    const job = (await response.json()) as GenerationJob;
    setStoryboard((current) =>
      current
        ? {
            ...current,
            shots: current.shots.map((item) =>
              item.id === shot.id
                ? {
                    ...item,
                    status: job.status === "succeeded" ? "completed" : "generating",
                  }
                : item,
            ),
          }
        : current,
    );
    if (job.status !== "succeeded") {
      setActiveJob(job);
    }
    return job;
  }

  async function generateShot() {
    const shot = canvasShot ?? selectedShot;
    if (!shot) {
      showBackendError(t("noShot"));
      return;
    }
    if (!hasVisionObjects) {
      showBackendError(t("visionObjectsRequired"));
      return;
    }
    setIsWorking(true);
    setActionError(null);
    try {
      const savedShot = await saveShotDraft(shot);
      if (!savedShot) return;
      if (!estimate) {
        const estimateResponse = await fetch(
          `${API_BASE_URL}/shots/${shot.id}/estimate`,
          {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(shotModelRoute()),
          },
        );
        if (!estimateResponse.ok) throw new Error("estimate-failed");
        setEstimate(parseCostEstimate(await estimateResponse.json()));
      }
      const job = await submitGeneration(savedShot, savedShot.prompt_en);
      if (job.status === "succeeded") {
        await refreshAssets();
      }
    } catch (error) {
      setGenerationErrorTarget("shot");
      setGenerationErrorMessage(
        error instanceof Error && error.message !== "generation-failed"
          ? error.message
          : generationFailureText("shot"),
      );
      setGenerationErrorOpen(true);
    } finally {
      setIsWorking(false);
    }
  }

  async function generateFromAgent() {
    const shot = canvasShot ?? selectedShot;
    if (!shot || shot.status === "completed") return;
    if (!hasVisionObjects) {
      showBackendError(t("visionObjectsRequired"));
      return;
    }
    setIsWorking(true);
    setActionError(null);
    try {
      const estimateResponse = await fetch(
        `${API_BASE_URL}/shots/${shot.id}/estimate`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(shotModelRoute()),
        },
      );
      if (!estimateResponse.ok) throw new Error("estimate-failed");
      const nextEstimate = parseCostEstimate(await estimateResponse.json());
      setEstimate(nextEstimate);
      if (!window.confirm(t("agentGenerateConfirm", { credits: nextEstimate.credits }))) {
        return;
      }
      const savedShot = await saveShotDraft(shot);
      if (!savedShot) return;
      await submitGeneration(savedShot, savedShot.prompt_en);
      const generationMessage: Message = {
        id: `generation-${crypto.randomUUID()}`,
        role: "assistant",
        content: t("agentGenerationStarted", {
          shot: shot.description,
        }),
        created_at: new Date().toISOString(),
      };
      beginAssistantStream(generationMessage);
      setMessages((current) => [
        ...current,
        generationMessage,
      ]);
      setMobilePanel("canvas");
    } catch (error) {
      setGenerationErrorTarget("shot");
      setGenerationErrorMessage(
        error instanceof Error && error.message !== "generation-failed"
          ? error.message
          : generationFailureText("shot"),
      );
      setGenerationErrorOpen(true);
    } finally {
      setIsWorking(false);
    }
  }

  async function runVisualReview() {
    if (
      !project ||
      !selectedAsset ||
      selectedAsset.kind !== "export" ||
      !visualReviewModel ||
      visualReviewMetrics.length === 0 ||
      isReviewing
    ) {
      return;
    }
    setIsReviewing(true);
    setVisualReviewError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/visual-review`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            asset_id: selectedAsset.id,
            model: visualReviewModel,
            metrics: visualReviewMetrics,
          }),
        },
      );
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | { error?: { message?: string } }
          | null;
        throw new Error(
          payload?.error?.message || "Visual review could not be completed.",
        );
      }
      setVisualReview((await response.json()) as VisualReview);
    } catch (error) {
      setVisualReviewError(
        error instanceof Error
          ? error.message
          : "Visual review could not be completed.",
      );
    } finally {
      setIsReviewing(false);
    }
  }

  function mediaUrl(path: string) {
    return new URL(path, API_BASE_URL).toString();
  }

  async function uploadVisionAsset(
    file: File,
    shotId?: string,
  ): Promise<Asset | null> {
    if (!project || isWorking) return null;
    setIsWorking(true);
    setActionError(null);
    const body = new FormData();
    body.append("file", file);
    if (shotId) body.append("shot_id", shotId);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/assets`, {
        method: "POST",
        credentials: "include",
        body,
      });
      if (!response.ok) throw new Error("upload-failed");
      const asset = (await response.json()) as Asset;
      setAssets((current) => [asset, ...current]);
      return asset;
    } catch {
      setActionError(t("uploadError"));
      return null;
    } finally {
      setIsWorking(false);
    }
  }

  async function addProjectMusic(trackId: string) {
    if (!project || isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/music-library/${trackId}`,
        { method: "POST", credentials: "include" },
      );
      if (!response.ok) throw new Error("music-add-failed");
      const asset = (await response.json()) as Asset;
      setAssets((current) =>
        current.some((item) => item.id === asset.id)
          ? current
          : [asset, ...current],
      );
      setDeliverySoundtrackId(asset.id);
    } catch {
      setActionError(t("uploadError"));
    } finally {
      setIsWorking(false);
    }
  }

  async function uploadCharacterAsset(
    character: Character,
    file: File,
  ): Promise<Asset | null> {
    if (!project || isWorking) return null;
    setIsWorking(true);
    setActionError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const response = await fetch(
        `${API_BASE_URL}/characters/${character.id}/assets`,
        {
          method: "POST",
          credentials: "include",
          body,
        },
      );
      if (!response.ok) throw new Error("character-upload-failed");
      const asset = (await response.json()) as Asset;
      setAssets((current) => [asset, ...current]);
      const nextDraft = {
        ...(characterDraft ?? {
          name: character.name,
          description: character.description,
          prompt_en: character.prompt_en,
          prompt_zh: character.prompt_zh,
        }),
        prompt_en: `${character.prompt_en.trim()} @${asset.id}`.trim(),
      };
      setCharacterDraft(nextDraft);
      const patchResponse = await fetch(
        `${API_BASE_URL}/projects/${project.id}/storyboard/characters/${character.id}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextDraft),
        },
      ).catch(() => null);
      if (patchResponse?.ok) {
        replaceCharacter((await patchResponse.json()) as Character);
      }
      return asset;
    } catch {
      setActionError(t("uploadError"));
      return null;
    } finally {
      setIsWorking(false);
    }
  }

  async function uploadSceneAsset(
    scene: Scene,
    file: File,
  ): Promise<Asset | null> {
    if (!project || isWorking) return null;
    setIsWorking(true);
    setActionError(null);
    const body = new FormData();
    body.append("file", file);
    try {
      const response = await fetch(`${API_BASE_URL}/scenes/${scene.id}/assets`, {
        method: "POST",
        credentials: "include",
        body,
      });
      if (!response.ok) throw new Error("scene-upload-failed");
      const asset = (await response.json()) as Asset;
      setAssets((current) => [asset, ...current]);
      const nextDraft = {
        ...(sceneDraft ?? {
          name: scene.name,
          description: scene.description,
          location: scene.location,
          prompt_en: scene.prompt_en,
          prompt_zh: scene.prompt_zh,
        }),
        prompt_en: `${scene.prompt_en.trim()} @${asset.id}`.trim(),
      };
      setSceneDraft(nextDraft);
      const patchResponse = await fetch(
        `${API_BASE_URL}/projects/${project.id}/storyboard/scenes/${scene.id}`,
        {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(nextDraft),
        },
      ).catch(() => null);
      if (patchResponse?.ok) {
        replaceScene((await patchResponse.json()) as Scene);
      }
      return asset;
    } catch {
      setActionError(t("uploadError"));
      return null;
    } finally {
      setIsWorking(false);
    }
  }

  async function estimateScene(scene: Scene) {
    if (isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const saved = await saveSceneDraft(scene);
      if (!saved) return;
      const response = await fetch(`${API_BASE_URL}/scenes/${scene.id}/estimate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(selectedModelRoute(sceneGenerationModel)),
      });
      if (!response.ok) throw new Error("scene-estimate-failed");
      setSceneEstimate(parseCostEstimate(await response.json()));
    } catch (error) {
      showBackendError(
        error instanceof Error && error.message !== "scene-estimate-failed"
          ? error.message
          : t("estimateError"),
        () => void estimateScene(scene),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function generateScene(scene: Scene) {
    if (isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const saved = await saveSceneDraft(scene);
      if (!saved) return;
      const reference = referencedAsset(saved.prompt_en, "image/");
      const scenePrompt = `${saved.prompt_en} ${scene.description}`.toLowerCase();
      const characterRefs = (storyboard?.characters ?? [])
        .filter(
          (entry) =>
            entry.name && scenePrompt.includes(entry.name.toLowerCase()),
        )
        .map((entry) => selectedResourceAssets[`character:${entry.id}`])
        .filter((id): id is string => Boolean(id));
      const sceneRef = selectedResourceAssets[`scene:${scene.id}`];
      const referenceIds = Array.from(
        new Set([
          ...(reference ? [reference.id] : []),
          ...(sceneRef ? [sceneRef] : []),
          ...characterRefs,
        ]),
      );
      const response = await fetch(`${API_BASE_URL}/scenes/${scene.id}/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          approved: true,
          generation_mode:
            referenceIds.length > 0 ? "image_to_image" : "text_to_image",
          reference_asset_id: referenceIds[0] ?? null,
          reference_asset_ids: referenceIds,
          ...selectedModelRoute(sceneGenerationModel),
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string }; detail?: unknown }
          | null;
        const detail = typeof body?.detail === "string" ? body.detail : "";
        throw new Error(
          body?.error?.message || detail || `HTTP ${response.status}`,
        );
      }
      const asset = (await response.json()) as Asset;
      setAssets((current) => [asset, ...current]);
      setGenerationNotice(generationSuccessText("scene"));
    } catch (error) {
      setGenerationErrorTarget("scene");
      setGenerationErrorMessage(
        error instanceof Error && error.message !== "scene-generation-failed"
          ? error.message
          : generationFailureText("scene"),
      );
      setGenerationErrorOpen(true);
    } finally {
      setIsWorking(false);
    }
  }

  async function estimateCharacter(character: Character) {
    if (isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const saved = await saveCharacterDraft(character);
      if (!saved) return;
      const response = await fetch(
        `${API_BASE_URL}/characters/${character.id}/estimate`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            selectedModelRoute(characterGenerationModel),
          ),
        },
      );
      if (!response.ok) throw new Error("character-estimate-failed");
      setCharacterEstimate(parseCostEstimate(await response.json()));
    } catch (error) {
      showBackendError(
        error instanceof Error && error.message !== "character-estimate-failed"
          ? error.message
          : t("estimateError"),
        () => void estimateCharacter(character),
      );
    } finally {
      setIsWorking(false);
    }
  }

  async function generateCharacter(character: Character) {
    if (isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const saved = await saveCharacterDraft(character);
      if (!saved) return;
      const reference = referencedAsset(saved.prompt_en, "image/");
      const ownRef = selectedResourceAssets[`character:${character.id}`];
      const referenceIds = Array.from(
        new Set([
          ...(reference ? [reference.id] : []),
          ...(ownRef ? [ownRef] : []),
        ]),
      );
      const response = await fetch(
        `${API_BASE_URL}/characters/${character.id}/generate`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            approved: true,
            generation_mode:
              referenceIds.length > 0 ? "image_to_image" : "text_to_image",
            reference_asset_id: referenceIds[0] ?? null,
            reference_asset_ids: referenceIds,
            ...selectedModelRoute(characterGenerationModel),
          }),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as
          | { error?: { message?: string }; detail?: unknown }
          | null;
        const detail = typeof body?.detail === "string" ? body.detail : "";
        throw new Error(
          body?.error?.message || detail || `HTTP ${response.status}`,
        );
      }
      const asset = (await response.json()) as Asset;
      setAssets((current) => [asset, ...current]);
      setGenerationNotice(generationSuccessText("character"));
    } catch (error) {
      setGenerationErrorTarget("character");
      setGenerationErrorMessage(
        error instanceof Error && error.message !== "character-generation-failed"
          ? error.message
          : generationFailureText("character"),
      );
      setGenerationErrorOpen(true);
    } finally {
      setIsWorking(false);
    }
  }

  async function exportProject(
    options: {
      aspectRatios?: Shot["aspect_ratio"][];
      soundtrackAssetId?: string | null;
      captions?: string;
    } = {},
  ): Promise<Asset[]> {
    if (!project || isExporting) return [];
    const aspectRatios = options.aspectRatios ?? deliveryAspectRatios;
    if (aspectRatios.length === 0) return [];
    setIsExporting(true);
    setActionError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/projects/${project.id}/exports`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aspect_ratios: aspectRatios,
          soundtrack_asset_id: options.soundtrackAssetId || null,
          captions: options.captions?.trim() || null,
          permission: "private",
        }),
      });
      if (!response.ok) throw new Error("export-failed");
      const payload = (await response.json()) as ExportResponse;
      setExportedAssets(payload.items);
      setExportCover(payload.cover);
      setAssets((current) => [
        ...(payload.cover ? [payload.cover] : []),
        ...payload.items,
        ...current,
      ]);
      if (payload.items[0]) {
        setSelectedCanvas({ kind: "asset", assetId: payload.items[0].id });
      }
      return payload.items;
    } catch {
      setActionError(t("exportError"));
      return [];
    } finally {
      setIsExporting(false);
    }
  }

  async function shareExport(asset: Asset) {
    if (isSharing) return;
    setIsSharing(true);
    setActionError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/assets/${asset.id}/share`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ expires_in_hours: 24 }),
      });
      if (!response.ok) throw new Error("share-failed");
      setShareLink((await response.json()) as ShareLink);
    } catch {
      setActionError(t("shareError"));
    } finally {
      setIsSharing(false);
    }
  }

  async function shareProject() {
    if (!project) return;
    setShareDialogOpen(true);
    setCollaborationLink(null);
    setShareCopied(false);
    setSharePermission("view");
    setSharePermissionOpen(false);
  }

  async function createCollaborationLink() {
    if (!project || isSharing) return;
    setSharePermissionOpen(false);
    setIsSharing(true);
    setActionError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/projects/${project.id}/collaborations`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            permission: sharePermission,
            collaborator_email: shareEmail.trim() || null,
            expires_in_hours: 24 * 7,
          }),
        },
      );
      if (!response.ok) throw new Error("collaboration-create-failed");
      setCollaborationLink((await response.json()) as ProjectCollaboration);
      setShareCopied(false);
    } catch {
      setActionError(t("shareError"));
    } finally {
      setIsSharing(false);
    }
  }

  async function copyCollaborationLink() {
    if (!collaborationLink) return;
    try {
      await navigator.clipboard.writeText(collaborationLink.share_url);
      setShareCopied(true);
    } catch {
      setActionError(t("shareError"));
    }
  }

  function openPublishDialog(asset: Asset) {
    setPublishAsset(asset);
    setPublishTitleDraft(
      project?.title ?? (locale.startsWith("zh") ? "视频小秘影片" : "VideoAgent film"),
    );
    setPublishPromptDraft(creativeBrief(project?.brief ?? ""));
    setPublishMessage(null);
  }

  async function publishFinalCut(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!publishAsset || isWorking) return;
    setIsWorking(true);
    setActionError(null);
    try {
      const response = await fetch(
        `${API_BASE_URL}/hots/from-asset/${publishAsset.id}`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: publishTitleDraft,
            prompt: publishPromptDraft,
            skill: "auto",
          }),
        },
      );
      if (!response.ok) throw new Error("publish-failed");
      setPublishMessage(copy.published);
    } catch {
      setActionError(
        locale.startsWith("zh")
          ? "成片发布失败，请稍后重试。"
          : "The final cut could not be published.",
      );
    } finally {
      setIsWorking(false);
    }
  }

  const visualMetricLabels: Record<VisualReviewMetricKey, string> = {
    character_consistency:
      locale.startsWith("zh") ? "人物一致性" : "Character consistency",
    style_consistency:
      locale.startsWith("zh") ? "风格一致性" : "Style consistency",
    prompt_alignment:
      locale.startsWith("zh") ? "提示词匹配" : "Prompt alignment",
    temporal_stability:
      locale.startsWith("zh") ? "时序稳定性" : "Temporal stability",
  };

  if (status === "loading") {
    return <div className="min-h-screen animate-pulse bg-[#11100d]" />;
  }

  if (!project) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#11100d] text-white">
        <div className="text-center">
          <div aria-level={1} className="text-2xl font-semibold" role="heading">
            {t("notFound")}
          </div>
          <Link className="mt-5 inline-flex items-center gap-2 text-[#5cc8ff]" href="/#assets">
            <ArrowLeft className="h-4 w-4" />
            {t("back")}
          </Link>
        </div>
      </main>
    );
  }

  const copy = workspaceCopy(locale);

  function generationFailureText(target: "shot" | "character" | "scene") {
    if (target === "character") return t("characterGenerationFailed");
    if (target === "scene") return t("sceneGenerationFailed");
    return t("shotGenerationFailed");
  }

  function generationSuccessText(target: "shot" | "character" | "scene") {
    if (target === "character") return t("characterGenerationSucceeded");
    if (target === "scene") return t("sceneGenerationSucceeded");
    return t("shotGenerationSucceeded");
  }

  function reasonLabel(code: string) {
    const labels: Record<string, string> = {
      ratio_native: copy.reasonRatio,
      duration_fits: copy.reasonDuration,
      references_supported: copy.reasonReferences,
      audio_supported: copy.reasonAudio,
      cheapest: copy.reasonCheapest,
      highest_quality: copy.reasonQuality,
      mock_provider: copy.reasonMock,
    };
    return labels[code] ?? code;
  }
  const canvasTitle = copy.storyboard;
  const activeDocumentMode =
    selectedCanvas.kind === "document" ? selectedCanvas.document : null;
  const settingPairs = [
    ...(project ? productionSettingPairs(project.brief, locale) : []),
    ...extractedConversationAttributes(messages, locale),
  ];

  function selectShot(shot: Shot) {
    setSelectedShotId(shot.id);
    setSelectedCanvas({ kind: "shot", shotId: shot.id });
    setEstimate(null);
    setMobilePanel("canvas");
  }

  return (
    <main
      className={cn(
        "project-workspace-shell flex min-h-0 overflow-hidden bg-[#080807]/[0.28] text-white backdrop-blur-[2px]",
        embedded
          ? "project-workspace-embedded h-[100dvh]"
          : "h-screen min-h-[680px]",
      )}
    >
      {!embedded ? (
        <div className="hidden xl:mr-3 xl:flex">
          <WorkspaceHistory
            activeProjectId={project.id}
            collapsed={historyCollapsed}
            draggingThreadId={draggingThreadId}
            locale={locale}
            onBeginDrag={beginThreadDrag}
            onDeleteFolder={(folder) => void deleteFolder(folder)}
            onDrop={dropThread}
            onNewFolder={() => {
              setRenamingFolder(null);
              setFolderName("");
              setFolderDialogOpen(true);
            }}
            onRenameFolder={(folder) => {
              setRenamingFolder(folder);
              setFolderName(folder.name);
              setFolderDialogOpen(true);
            }}
            onToggleCollapsed={() => setHistoryCollapsed((current) => !current)}
            onToggleFolder={(folderId) =>
              setOpenFolders((current) =>
                current.includes(folderId)
                  ? current.filter((id) => id !== folderId)
                  : [...current, folderId],
              )
            }
            openFolders={openFolders}
            workspace={workspace}
          />
        </div>
      ) : null}

      <section className="flex min-w-0 flex-1 flex-col">
        <div
          className={cn(
            "workspace-grid grid min-h-0 flex-1",
            assetsPanelCollapsed && "assets-collapsed",
            agentPanelCollapsed && "agent-collapsed",
          )}
          style={
            {
              "--assets-pane-width": assetsPanelCollapsed
                ? "58px"
                : assetsPaneWidth
                  ? `${assetsPaneWidth}px`
                  : "clamp(220px, 18vw, 300px)",
              "--agent-pane-width": agentPanelCollapsed
                ? "58px"
                : agentPaneWidth
                  ? `${agentPaneWidth}px`
                  : "clamp(280px, 22vw, 360px)",
            } as CSSProperties
          }
        >
          <div
            className={cn(
              "min-h-0 xl:flex",
              mobilePanel === "assets" ? "flex" : "hidden",
            )}
          >
            <AssetsTree
              assets={assets}
              collapsed={assetsPanelCollapsed}
              copy={copy}
              locale={locale}
              onAddMusic={(trackId) => void addProjectMusic(trackId)}
              onUploadMusic={(file) => void uploadVisionAsset(file)}
              onDeleteAsset={(asset) => void deleteProjectAsset(asset)}
              onResizeStart={(event) => beginPaneResize("assets", event)}
              onSelectAsset={(resourceType, resourceId, assetId) =>
                void setSelectedAsset(resourceType, resourceId, assetId)
              }
              onSelect={(selection) => {
                setSelectedCanvas(selection);
                if (selection.kind === "shot") setSelectedShotId(selection.shotId);
                if (selection.kind === "character") {
                  setCharacterEstimate(null);
                }
                setMobilePanel("canvas");
              }}
              onToggleCollapsed={() =>
                setAssetsPanelCollapsed((current) => !current)
              }
              selected={selectedCanvas}
              selectedResourceAssets={selectedResourceAssets}
              storyboard={storyboard}
              versions={storyboardVersions}
              onRestoreVersion={(version) =>
                void restoreStoryboardVersion(version)
              }
            />
          </div>

          <section
            className={cn(
              "min-h-0 min-w-0 flex-col bg-[#0b0a08]/[0.7] backdrop-blur-lg xl:flex",
              mobilePanel === "canvas" ? "flex" : "hidden",
            )}
          >
            <div
              className="flex h-[88px] shrink-0 items-center justify-between gap-3 border-b border-white/[0.07] bg-[#0b0a08]/[0.96] px-5"
              data-testid="workspace-header-canvas"
            >
              <span className="flex min-w-0 items-center gap-2 text-[12px] font-medium text-white/82">
                <Clapperboard className="h-4 w-4 shrink-0 text-[#6eb8ff]" />
                <span className="truncate">{canvasTitle}</span>
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="mr-1 text-[11px] text-white/32">
                  {savedAt
                    ? `${copy.savedAt} ${formatSavedTime(savedAt)}`
                    : copy.notSaved}
                </span>
                {latestBuildId ? (
                  <a
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] font-medium text-white/62 hover:border-[#1677ff]/35 hover:text-white"
                    href={`${API_BASE_URL}/projects/${projectId}/builds/${latestBuildId}/preview`}
                    rel="noreferrer"
                    target="_blank"
                  >
                    {locale.startsWith("zh") ? "构建预览" : "Build preview"}
                  </a>
                ) : null}
                {canEdit ? (
                  <button
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] font-medium text-white/62 hover:border-[#1677ff]/35 hover:text-white disabled:opacity-35"
                    disabled={isWorking}
                    onClick={() => void useChloeLin()}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "使用 Chloe Lin" : "Use Chloe Lin"}
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] font-medium text-white/62 hover:border-[#1677ff]/35 hover:text-white disabled:opacity-35"
                    onClick={() => void openTimeline()}
                    type="button"
                  >
                    <Film className="h-4 w-4" />
                    {locale.startsWith("zh") ? "时间线" : "Timeline"}
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    className="flex items-center gap-1.5 rounded-lg bg-[#1677ff]/15 px-3 py-2 text-[12px] font-semibold text-[#a8ddff] hover:bg-[#1677ff]/25 disabled:opacity-35"
                    disabled={isWorking}
                    onClick={() => void runBuild()}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "构建" : "Build"}
                  </button>
                ) : null}
                {canEdit ? (
                  <button
                    className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] font-medium text-white/62 hover:border-[#1677ff]/35 hover:text-white disabled:opacity-35"
                    data-testid="save-version"
                    disabled={!storyboard || isSavingVersion}
                    onClick={() => void saveStoryboardVersion()}
                    type="button"
                  >
                    {isSavingVersion ? (
                      <LoaderCircle className="h-4 w-4 animate-spin" />
                    ) : (
                      <SaveIcon className="h-4 w-4" />
                    )}
                    {copy.save}
                  </button>
                ) : null}
                {(project.access_permission ?? "owner") === "owner" ? (
                <button
                  className="flex items-center gap-1.5 rounded-lg bg-[#1677ff] px-3 py-2 text-[12px] font-semibold text-white"
                  onClick={() => void shareProject()}
                  type="button"
                >
                  <Share2 className="h-4 w-4" />
                  {copy.share}
                </button>
                ) : null}
              </div>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">
              {activeJob ? (
                <div
                  aria-live="polite"
                  className="sticky top-0 z-20 mx-4 mt-4 flex items-start gap-3 rounded-xl border border-[#1677ff]/25 bg-[#0b1728]/[0.96] px-4 py-3 shadow-lg shadow-black/20 backdrop-blur-xl sm:mx-6"
                  data-testid="generation-progress"
                >
                  <LoaderCircle className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-[#6eb8ff]" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-semibold text-white/80">
                      {t("generating")}
                    </p>
                    <p className="mt-1 text-[12px] leading-5 text-white/45">
                      {activeJob.status === "running"
                        ? copy.generationRunning
                        : activeJob.status === "submission_uncertain"
                          ? copy.generationConfirming
                          : copy.generationWaiting}
                    </p>
                  </div>
                </div>
              ) : null}
              {selectedCanvas.kind === "settings" ? (
                <article className="mx-auto max-w-4xl px-6 py-10 sm:px-10">
                  <p className="text-[12px] font-semibold text-[#6eb8ff]">
                    {copy.settings}
                  </p>
                  <h2 className="mt-4 max-w-3xl font-display text-4xl leading-tight text-white/90">
                    {project.title}
                  </h2>
                  <form
                    className="mt-7 space-y-3"
                    key={`${project.id}-${project.updated_at}`}
                    onSubmit={(event) => {
                      event.preventDefault();
                      const form = new FormData(event.currentTarget);
                      void saveProjectBrief(String(form.get("brief") ?? ""));
                    }}
                  >
                    <textarea
                      className="min-h-36 w-full resize-y rounded-xl border border-white/[0.08] bg-white/[0.025] px-4 py-3 text-[16px] leading-8 text-white/68 outline-none focus:border-[#1677ff]/40"
                      defaultValue={creativeBrief(project.brief)}
                      disabled={!canEdit}
                      name="brief"
                    />
                    <button
                      className="rounded-lg bg-[#1677ff] px-4 py-2 text-[12px] font-semibold text-white disabled:opacity-35"
                      disabled={!canEdit}
                      type="submit"
                    >
                      {copy.saveDirection}
                    </button>
                  </form>
                  <section className="mt-8 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-5">
                    <h3 className="text-[15px] font-semibold text-white/76">
                      {copy.settingAttributes}
                    </h3>
                    <form
                      className="mt-4 divide-y divide-white/[0.06]"
                      key={`${project.id}-${project.updated_at}-settings`}
                      onSubmit={(event) => {
                        event.preventDefault();
                        const form = new FormData(event.currentTarget);
                        void saveProjectSettings(
                          settingPairs.map((pair, index) => ({
                            label: pair.label,
                            value: String(form.get(`setting-${index}`) ?? ""),
                          })),
                        );
                      }}
                    >
                      {settingPairs.map((pair, index) => (
                        <div
                          className="grid grid-cols-[112px_minmax(0,1fr)] gap-3 py-2.5 text-[13px]"
                          key={`${pair.label}-${pair.value}`}
                        >
                          <span className="text-white/32">{pair.label}</span>
                          <input
                            aria-label={`${pair.label} setting`}
                            className="min-w-0 rounded-lg border border-transparent bg-transparent px-2 py-1 text-white/68 outline-none transition hover:border-white/[0.08] focus:border-[#1677ff]/40 focus:bg-white/[0.025]"
                            defaultValue={pair.value}
                            disabled={!canEdit}
                            name={`setting-${index}`}
                          />
                        </div>
                      ))}
                      <div className="pt-3">
                        <button
                          className="rounded-lg bg-[#1677ff] px-4 py-2 text-[12px] font-semibold text-white disabled:opacity-35"
                          disabled={!canEdit || settingPairs.length === 0}
                          type="submit"
                        >
                          {copy.saveSettings}
                        </button>
                      </div>
                    </form>
                  </section>
                </article>
              ) : null}

              {selectedCanvas.kind === "document" ? (
                <article
                  className="mx-auto max-w-4xl px-6 py-8 sm:px-10"
                  data-document-mode={activeDocumentMode ?? "storyboard"}
                >
                  <div className="flex items-start justify-between gap-5 border-b border-white/[0.07] pb-6">
                    <div>
                      <p className="text-[12px] font-semibold text-[#6eb8ff]">
                        {copy[selectedCanvas.document]}
                      </p>
                      <h2 className="mt-3 line-clamp-2 font-display text-2xl leading-tight text-white/88">
                        {project.title}
                      </h2>
                    </div>
                    {storyboard ? (
                      <span className="shrink-0 rounded-lg border border-white/[0.08] px-3 py-2 text-[10px] text-white/28">
                        v{storyboard.version}
                      </span>
                    ) : null}
                  </div>
                  {storyboard ? (
                    <div className="mt-6 space-y-3">
                      {storyboard.shots.map((shot) => (
                        <form
                          className="group w-full rounded-2xl border border-white/[0.07] bg-white/[0.018] p-5 text-left transition hover:border-[#1677ff]/25 hover:bg-[#1677ff]/[0.025]"
                          key={shot.id}
                          onSubmit={(event) => {
                            event.preventDefault();
                            const form = new FormData(event.currentTarget);
                            const content = String(form.get("content") ?? "");
                            void saveShotDraft(shot, {
                              description:
                                activeDocumentMode === "outline"
                                  ? content
                                  : shot.description,
                              prompt_en:
                                activeDocumentMode === "script"
                                  ? content
                                  : shot.prompt_en,
                              prompt_zh: shot.prompt_zh,
                              duration_seconds: shot.duration_seconds,
                              aspect_ratio: shot.aspect_ratio,
                              generation_mode: shot.generation_mode,
                            });
                          }}
                        >
                          <div className="flex items-center justify-between gap-4">
                            <span
                              className="truncate text-[12px] font-semibold text-[#6eb8ff]"
                              title={shot.description}
                            >
                              {shot.name || shortLabel(shot.description)}
                            </span>
                            <span className="flex flex-wrap items-center justify-end gap-2">
                              <span className="rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 py-1 text-[12px] text-white/38">
                                {shot.duration_seconds}s
                              </span>
                              <span className="rounded-md border border-white/[0.08] bg-white/[0.025] px-2.5 py-1 text-[12px] text-white/38">
                                {shot.aspect_ratio}
                              </span>
                              <button
                                className="rounded-md border border-white/[0.08] px-2.5 py-1 text-[12px] text-white/42 hover:text-white"
                                onClick={() => selectShot(shot)}
                                type="button"
                              >
                                {copy.open}
                              </button>
                            </span>
                          </div>
                          <textarea
                            aria-label={`Edit ${activeDocumentMode} for ${copy.shot} ${shot.index + 1}`}
                            className="mt-3 min-h-24 w-full resize-y rounded-xl border border-transparent bg-transparent px-1 py-1 text-[17px] font-medium leading-8 text-white/82 outline-none transition hover:border-white/[0.07] focus:border-[#1677ff]/35 focus:bg-white/[0.02] disabled:opacity-70"
                            defaultValue={
                              activeDocumentMode === "outline"
                                ? shot.description
                                : locale.startsWith("zh") && shot.prompt_zh
                                  ? shot.prompt_zh
                                  : shot.prompt_en
                            }
                            disabled={!canEdit}
                            key={`${shot.id}-${activeDocumentMode}-${shot.description}-${shot.prompt_en}`}
                            name="content"
                          />
                          <div className="mt-3 flex justify-end">
                            <button
                              className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58 hover:text-white disabled:opacity-35"
                              disabled={!canEdit}
                              type="submit"
                            >
                              {activeDocumentMode === "outline"
                                ? copy.saveOutline
                                : activeDocumentMode === "script"
                                  ? copy.saveScript
                                  : copy.saveDirection}
                            </button>
                          </div>
                        </form>
                      ))}
                    </div>
                  ) : (
                    <div className="mt-10 rounded-2xl border border-dashed border-white/[0.1] p-10 text-center text-white/30">
                      {t("starterBody")}
                      <button
                        className="mx-auto mt-5 flex items-center gap-2 rounded-lg bg-[#1677ff] px-4 py-2.5 text-[12px] font-semibold text-white disabled:opacity-40"
                        disabled={isWorking}
                        onClick={() => void createStarterStoryboard()}
                        type="button"
                      >
                        <WandSparkles className="h-4 w-4" />
                        {t("createStarter")}
                      </button>
                    </div>
                  )}
                </article>
              ) : null}

              {selectedCanvas.kind === "character" && selectedCharacter ? (
                <article className="mx-auto max-w-4xl px-6 py-8 sm:px-10">
                  <div className="rounded-2xl border border-white/[0.07] p-5">
                    <label className="block text-[12px] text-white/38">
                      <span>{copy.characterName}</span>
                      <input
                        className="mt-2 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-[16px] text-white/78 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setCharacterDraft((current) =>
                            current
                              ? { ...current, name: event.target.value }
                              : current,
                          )
                        }
                        value={characterDraft?.name ?? ""}
                      />
                    </label>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.description}</span>
                      <textarea
                        aria-label={copy.description}
                        className="mt-2 min-h-24 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white/70 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setCharacterDraft((current) =>
                            current
                              ? { ...current, description: event.target.value }
                              : current,
                          )
                        }
                        value={characterDraft?.description ?? ""}
                      />
                    </label>
                    <div className="mt-4">
                      <WorkspaceModelSelect
                        allowProjectDefault={false}
                        label={copy.imageModel}
                        onChange={(value) => {
                          setCharacterGenerationModel(value);
                          setCharacterEstimate(null);
                        }}
                        options={modelChoices.image}
                        value={characterGenerationModel}
                      />
                    </div>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.prompt}</span>
                      <textarea
                        aria-label={copy.characterPrompt}
                        className="mt-2 min-h-32 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white/70 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setCharacterDraft((current) =>
                            current
                              ? { ...current, prompt_en: event.target.value }
                              : current,
                          )
                        }
                        value={characterDraft?.prompt_en ?? ""}
                      />
                    </label>
                    <div className="mt-3 flex justify-end">
                      <button
                        className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58 hover:text-white disabled:opacity-35"
                        disabled={!canEdit}
                        onClick={() => void saveCharacterDraft(selectedCharacter)}
                        type="button"
                      >
                        {copy.saveCharacter}
                      </button>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60">
                        <Upload className="h-3.5 w-3.5 text-[#4facff]" />
                        {copy.upload}
                        <input
                          accept="image/*"
                          aria-label={copy.uploadCharacterImage}
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.currentTarget.value = "";
                            if (file) {
                              void uploadCharacterAsset(selectedCharacter, file);
                            }
                          }}
                          type="file"
                        />
                      </label>
                      <button
                        className="rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 disabled:opacity-35"
                        disabled={isWorking}
                        onClick={() => void estimateCharacter(selectedCharacter)}
                        type="button"
                      >
                        {characterEstimate
                          ? `${copy.estimate} · ${characterEstimate.credits}`
                          : copy.estimate}
                      </button>
                      <button
                        className="rounded-xl bg-[#1677ff] px-3 py-2.5 text-[12px] font-semibold text-white disabled:opacity-35"
                        disabled={
                          isWorking || workflow?.status !== "approved"
                        }
                        onClick={() => void generateCharacter(selectedCharacter)}
                        type="button"
                      >
                        {isWorking ? copy.generating : copy.generate}
                      </button>
                    </div>
                    {characterEstimate ? (
                      <p className="mt-3 rounded-lg bg-[#1677ff]/[0.08] px-3 py-2 text-[12px] text-[#a8ddff]">
                        {t("estimatedCredits")}: {characterEstimate.credits} · {characterEstimate.provider}
                      </p>
                    ) : null}
                    {workflow?.status !== "approved" ? (
                      <p className="mt-3 rounded-lg border border-[#1677ff]/20 px-3 py-2 text-[12px] text-[#a8ddff]">
                        {copy.approvalRequired}
                      </p>
                    ) : null}
                  </div>
                  <section className="mt-5 rounded-2xl border border-white/[0.07] p-4">
                    <p className="mb-3 text-[12px] font-semibold text-white/38">
                      {copy.results}
                    </p>
                    <AssetResultList
  copy={copy}
                      assets={assets.filter(
                        (asset) =>
                          asset.content_type.startsWith("image/") &&
                          asset.filename.startsWith(
                            `character-${selectedCharacter.id}-`,
                          ),
                      )}
                      onDelete={(asset) => void deleteProjectAsset(asset)}
                      onOpen={(asset) =>
                        setSelectedCanvas({ kind: "asset", assetId: asset.id })
                      }
                      onSelect={(assetId) =>
                        void setSelectedAsset(
                          "character",
                          selectedCharacter.id,
                          assetId,
                        )
                      }
                      selectedAssetId={
                        selectedResourceAssets[
                          `character:${selectedCharacter.id}`
                        ]
                      }
                    />
                  </section>
                </article>
              ) : null}

              {selectedCanvas.kind === "scene" && selectedScene ? (
                <article className="mx-auto max-w-4xl px-6 py-8 sm:px-10">
                  <div className="rounded-2xl border border-white/[0.07] p-5">
                    <label className="block text-[12px] text-white/38">
                      <span>{copy.sceneName}</span>
                      <input
                        aria-label={copy.sceneName}
                        className="mt-2 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-[16px] text-white/78 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setSceneDraft((current) =>
                            current
                              ? { ...current, name: event.target.value }
                              : current,
                          )
                        }
                        value={sceneDraft?.name ?? ""}
                      />
                    </label>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.location}</span>
                      <input
                        aria-label={copy.location}
                        className="mt-2 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-[16px] text-white/78 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setSceneDraft((current) =>
                            current
                              ? { ...current, location: event.target.value }
                              : current,
                          )
                        }
                        value={sceneDraft?.location ?? ""}
                      />
                    </label>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.description}</span>
                      <textarea
                        aria-label={copy.sceneDescription}
                        className="mt-2 min-h-24 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white/70 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setSceneDraft((current) =>
                            current
                              ? { ...current, description: event.target.value }
                              : current,
                          )
                        }
                        value={sceneDraft?.description ?? ""}
                      />
                    </label>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.prompt}</span>
                      <textarea
                        aria-label={copy.scenePrompt}
                        className="mt-2 min-h-32 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white/70 outline-none"
                        disabled={!canEdit}
                        onChange={(event) =>
                          setSceneDraft((current) =>
                            current
                              ? { ...current, prompt_en: event.target.value }
                              : current,
                          )
                        }
                        value={sceneDraft?.prompt_en ?? ""}
                      />
                    </label>
                    <div className="mt-4">
                      <WorkspaceModelSelect
                        allowProjectDefault={false}
                        label={copy.imageModel}
                        onChange={(value) => {
                          setSceneGenerationModel(value);
                          setSceneEstimate(null);
                        }}
                        options={modelChoices.image}
                        value={sceneGenerationModel}
                      />
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 hover:border-[#1677ff]/35 hover:text-white">
                        <Upload className="h-3.5 w-3.5 text-[#4facff]" />
                        {copy.upload}
                        <input
                          accept="image/*"
                          aria-label={copy.uploadSceneImage}
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.currentTarget.value = "";
                            if (file) {
                              void uploadSceneAsset(selectedScene, file);
                            }
                          }}
                          type="file"
                        />
                      </label>
                      <button
                        className="rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 hover:text-white disabled:opacity-35"
                        disabled={isWorking}
                        onClick={() => void estimateScene(selectedScene)}
                        type="button"
                      >
                        {sceneEstimate
                          ? `${copy.estimate} · ${sceneEstimate.credits}`
                          : copy.estimate}
                      </button>
                      <button
                        className="rounded-xl bg-[#1677ff] px-3 py-2.5 text-[12px] font-semibold text-white disabled:opacity-35"
                        disabled={!canEdit || isWorking}
                        onClick={() => void generateScene(selectedScene)}
                        type="button"
                      >
                        {isWorking ? copy.generating : copy.generate}
                      </button>
                    </div>
                    <div className="mt-3 flex justify-end">
                      <button
                        className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58 hover:text-white disabled:opacity-35"
                        disabled={!canEdit || isWorking}
                        onClick={() => void saveSceneDraft(selectedScene)}
                        type="button"
                      >
                        {copy.saveScene}
                      </button>
                    </div>
                    {sceneEstimate ? (
                      <p className="mt-3 rounded-lg bg-[#1677ff]/[0.08] px-3 py-2 text-[12px] text-[#a8ddff]">
                        {t("estimatedCredits")}: {sceneEstimate.credits} ·{" "}
                        {sceneEstimate.provider}
                      </p>
                    ) : null}
                  </div>
                  <section className="mt-5 rounded-2xl border border-white/[0.07] p-4">
                    <p className="mb-3 text-[12px] font-semibold text-white/38">
                      {copy.results}
                    </p>
                    <AssetResultList
  copy={copy}
                      assets={assets.filter(
                        (asset) =>
                          asset.content_type.startsWith("image/") &&
                          asset.filename.startsWith(
                            `scene-${selectedScene.id}-`,
                          ),
                      )}
                      onDelete={(asset) => void deleteProjectAsset(asset)}
                      onOpen={(asset) =>
                        setSelectedCanvas({ kind: "asset", assetId: asset.id })
                      }
                      onSelect={(assetId) =>
                        void setSelectedAsset(
                          "scene",
                          selectedScene.id,
                          assetId,
                        )
                      }
                      selectedAssetId={
                        selectedResourceAssets[`scene:${selectedScene.id}`]
                      }
                    />
                  </section>
                </article>
              ) : null}

              {selectedCanvas.kind === "shot" && canvasShot ? (
                <article className="mx-auto max-w-4xl px-6 py-8 sm:px-10">
                  <div className="aspect-video overflow-hidden rounded-2xl border border-white/[0.08] bg-[radial-gradient(circle_at_72%_20%,rgba(22,119,255,0.26),transparent_28%),linear-gradient(145deg,#13213d,#080c13)] p-6">
                    <div className="flex h-full flex-col justify-between">
                      <div className="flex items-center justify-between">
                        <span
                          className="max-w-[60%] truncate rounded-full bg-black/25 px-3 py-1.5 text-[12px] font-semibold backdrop-blur"
                          title={canvasShot.description}
                        >
                          {canvasShot.name || shortLabel(canvasShot.description)}
                        </span>
                        {canvasShot.status === "completed" ? (
                          <span className="grid size-8 place-items-center rounded-full bg-emerald-400 text-[#122016]">
                            <Check className="h-4 w-4" />
                          </span>
                        ) : null}
                      </div>
                      <div>
                        <p className="max-w-2xl font-display text-2xl leading-tight text-white/85">
                          {shotDraft?.description ?? canvasShot.description}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <span className="rounded-md border border-white/[0.1] bg-black/20 px-2.5 py-1 text-[12px] text-white/52">
                            {shotDraft?.duration_seconds ?? canvasShot.duration_seconds}s
                          </span>
                          <span className="rounded-md border border-white/[0.1] bg-black/20 px-2.5 py-1 text-[12px] text-white/52">
                            {shotDraft?.aspect_ratio ?? canvasShot.aspect_ratio}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 rounded-2xl border border-white/[0.07] p-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <label className="text-[12px] text-white/38 sm:col-span-2">
                        <span>{copy.description}</span>
                        <textarea
                          className="mt-2 min-h-20 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-[15px] leading-6 text-white/78 outline-none focus:border-[#1677ff]/40"
                          onChange={(event) =>
                            setShotDraft((current) =>
                              current
                                ? { ...current, description: event.target.value }
                                : current,
                            )
                          }
                          value={shotDraft?.description ?? ""}
                        />
                      </label>
                      <label className="text-[12px] text-white/38">
                        <span>{copy.duration}</span>
                        <input
                          className="mt-2 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-2 text-white/78 outline-none"
                          max={30}
                          min={1}
                          onChange={(event) =>
                            setShotDraft((current) =>
                              current
                                ? {
                                    ...current,
                                    duration_seconds: Number(event.target.value),
                                  }
                                : current,
                            )
                          }
                          type="number"
                          value={shotDraft?.duration_seconds ?? 5}
                        />
                      </label>
                      <label className="text-[12px] text-white/38">
                        <span>{copy.ratio}</span>
                        <select
                          className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-white/78 outline-none"
                          onChange={(event) =>
                            setShotDraft((current) =>
                              current
                                ? {
                                    ...current,
                                    aspect_ratio: event.target.value as Shot["aspect_ratio"],
                                  }
                                : current,
                            )
                          }
                          value={shotDraft?.aspect_ratio ?? "16:9"}
                        >
                          <option value="16:9">16:9</option>
                          <option value="21:9">21:9</option>
                          <option value="9:16">9:16</option>
                          <option value="1:1">1:1</option>
                        </select>
                      </label>
                    </div>
                    <div className="mt-4">
                      <WorkspaceModelSelect
                        label={copy.videoModel}
                        defaultLabel={copy.projectDefault}
                        onChange={(value) => {
                          setShotGenerationModel(value);
                          setEstimate(null);
                        }}
                        options={[
                          { id: "auto", label: copy.autoModel, provider: "" },
                          ...modelChoices.video,
                        ]}
                        value={shotGenerationModel}
                      />
                      {shotGenerationModel === "auto" ? (
                        <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[12px] text-white/45">
                          {shotRecommendation ? (
                            <>
                              <span className="text-white/35">
                                {copy.recommendedModel}：
                              </span>
                              <span className="text-[#4facff]">
                                {shotRecommendation.display}
                              </span>
                              <span className="ml-2 text-white/30">
                                {shotRecommendation.reasons
                                  .map((code) => reasonLabel(code))
                                  .join(" · ")}
                              </span>
                            </>
                          ) : (
                            copy.autoHint
                          )}
                          <div className="mt-2 flex items-center gap-2">
                            <span>{copy.preference}</span>
                            <select
                              aria-label={copy.preference}
                              className="rounded-lg border border-white/[0.09] bg-[#11100d] px-2 py-1 text-[12px] text-white/72 outline-none"
                              onChange={(event) =>
                                setShotPreference(
                                  event.target.value as
                                    | "budget"
                                    | "balanced"
                                    | "quality",
                                )
                              }
                              value={shotPreference}
                            >
                              <option value="budget">
                                {copy.preferenceBudget}
                              </option>
                              <option value="balanced">
                                {copy.preferenceBalanced}
                              </option>
                              <option value="quality">
                                {copy.preferenceQuality}
                              </option>
                            </select>
                          </div>
                        </div>
                      ) : null}
                      <div className="mt-3 grid gap-3 sm:grid-cols-3">
                        <label className="text-[12px] text-white/38">
                          <span>{copy.taskType}</span>
                          <select
                            aria-label={copy.taskType}
                            className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-[13px] text-white/72 outline-none"
                            onChange={(event) =>
                              setShotTaskType(
                                event.target.value as
                                  | "auto"
                                  | "reference"
                                  | "edit"
                                  | "extend",
                              )
                            }
                            value={shotTaskType}
                          >
                            <option value="auto">{copy.auto}</option>
                            <option value="reference">{copy.referenceRemake}</option>
                            <option value="edit">{copy.edit}</option>
                            <option value="extend">{copy.extend}</option>
                          </select>
                        </label>
                        <label className="text-[12px] text-white/38">
                          <span>{copy.audio}</span>
                          <select
                            aria-label={copy.shotAudio}
                            className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-[13px] text-white/72 outline-none"
                            onChange={(event) =>
                              setShotAudioMode(
                                event.target.value as "auto" | "on" | "off",
                              )
                            }
                            value={shotAudioMode}
                          >
                            <option value="auto">{copy.auto}</option>
                            <option value="on">{copy.on}</option>
                            <option value="off">{copy.off}</option>
                          </select>
                        </label>
                        <label className="text-[12px] text-white/38">
                          <span>{copy.resolution}</span>
                          <select
                            aria-label={copy.shotResolution}
                            className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-[13px] text-white/72 outline-none"
                            onChange={(event) =>
                              setShotResolution(
                                event.target.value as
                                  | "auto"
                                  | "720p"
                                  | "1080p"
                                  | "4k",
                              )
                            }
                            value={shotResolution}
                          >
                            <option value="auto">{copy.auto}</option>
                            <option value="720p">720p</option>
                            <option value="1080p">1080p</option>
                            <option value="4k">4K</option>
                          </select>
                        </label>
                      </div>
                      <p className="mt-2 text-[12px] leading-5 text-white/32">
                        {locale.startsWith("zh")
                          ? "参考素材按 Prompt 中 @asset-id 的顺序提交；支持的模型最多接收 15 个图片、视频或音频参考。"
                          : "References follow their `@asset-id` order in the prompt. Up to 15 image, video, or audio references can be passed to a capable Agent model."}
                      </p>
                    </div>
                    <label className="mt-4 block text-[12px] text-white/38">
                      <span>{copy.prompt}</span>
                      <textarea
                        aria-label={copy.shotPrompt}
                        className="mt-2 min-h-40 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white/70 outline-none focus:border-[#1677ff]/40"
                        onChange={(event) =>
                          setShotDraft((current) =>
                            current
                              ? { ...current, prompt_en: event.target.value }
                              : current,
                          )
                        }
                        value={shotDraft?.prompt_en ?? ""}
                      />
                    </label>
                    <details
                      className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
                      onToggle={(event) => {
                        if (event.currentTarget.open) {
                          void loadShotProgram(canvasShot);
                          void loadShotProgramTemplates();
                        }
                      }}
                    >
                      <summary className="cursor-pointer text-[12px] text-white/55">
                        {locale.startsWith("zh") ? "视觉程序 / Shot DSL" : "Visual program / Shot DSL"}
                      </summary>
                      {shotProgramTemplates.length > 0 ? (
                        <div className="mt-3 flex flex-wrap items-end gap-2">
                          <label className="min-w-48 flex-1 text-[11px] text-white/38">
                            <span>{locale.startsWith("zh") ? "从模板开始" : "Start from template"}</span>
                            <select
                              className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12px] text-white outline-none"
                              onChange={(event) => setShotProgramTemplateId(event.target.value)}
                              value={shotProgramTemplateId}
                            >
                              {shotProgramTemplates.map((template) => (
                                <option key={template.id} value={template.id}>
                                  {template.title}
                                </option>
                              ))}
                            </select>
                          </label>
                          <button
                            className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58"
                            onClick={() => {
                              const template = shotProgramTemplates.find(
                                (item) => item.id === shotProgramTemplateId,
                              );
                              if (template) {
                                setShotProgramText(JSON.stringify(template.program, null, 2));
                              }
                            }}
                            type="button"
                          >
                            {locale.startsWith("zh") ? "应用模板" : "Use template"}
                          </button>
                        </div>
                      ) : null}
                      <textarea
                        className="mt-3 min-h-48 w-full resize-y rounded-xl border border-white/[0.09] bg-black/20 px-3 py-2 font-mono text-[11px] leading-5 text-white/70 outline-none"
                        onChange={(event) => setShotProgramText(event.target.value)}
                        placeholder='{"version":1,"duration_seconds":5,"entities":[],"actions":[],"camera":{"movement":"static","start":0,"end":5},"layers":{"order":[]}}'
                        value={shotProgramText}
                      />
                      {shotProgramError ? (
                        <p className="mt-2 text-[11px] text-red-300">{shotProgramError}</p>
                      ) : null}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <button
                          className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58 disabled:opacity-35"
                          disabled={shotProgramBusy || !shotProgramText?.trim()}
                          onClick={() => void saveShotProgram(canvasShot)}
                          type="button"
                        >
                          {locale.startsWith("zh") ? "保存程序" : "Save program"}
                        </button>
                        <button
                          className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] text-[#a8ddff] disabled:opacity-35"
                          disabled={shotProgramBusy || !shotProgramText?.trim()}
                          onClick={() => void previewShotProgram(canvasShot)}
                          type="button"
                        >
                          {locale.startsWith("zh") ? "控制预览" : "Control preview"}
                        </button>
                      </div>
                    </details>
                    <div className="mt-3 flex justify-end">
                      <button
                        className="rounded-lg border border-white/[0.09] px-3 py-2 text-[12px] text-white/58 hover:text-white"
                        onClick={() => void saveShotDraft(canvasShot)}
                        type="button"
                      >
                        {copy.saveShot}
                      </button>
                    </div>
                    <div className="mt-4 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
                      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 hover:border-[#1677ff]/35 hover:text-white">
                        <Upload className="h-3.5 w-3.5 text-[#4facff]" />
                        {copy.upload}
                        <input
                          accept="image/*,video/*,audio/*"
                          aria-label={copy.uploadShotReference}
                          className="hidden"
                          onChange={(event) => {
                            const file = event.target.files?.[0];
                            event.currentTarget.value = "";
                            if (!file) return;
                            void uploadVisionAsset(file, canvasShot.id).then(
                              async (asset) => {
                                if (!asset || !shotDraft) return;
                                const next = {
                                  ...shotDraft,
                                  prompt_en: `${shotDraft.prompt_en.trim()} @${asset.id}`,
                                };
                                setShotDraft(next);
                                await saveShotDraft(canvasShot, next);
                              },
                            );
                          }}
                          type="file"
                        />
                      </label>
                      <button
                        className="rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 hover:text-white disabled:opacity-35"
                        disabled={isWorking}
                        onClick={() => void estimateShot()}
                        type="button"
                      >
                        {estimate
                          ? `${copy.estimate} · ${estimate.credits}`
                          : copy.estimate}
                      </button>
                      <button
                        className="rounded-xl bg-[#1677ff] px-3 py-2.5 text-[12px] font-semibold text-white disabled:opacity-35"
                        disabled={
                          isWorking ||
                          Boolean(activeJob) ||
                          canvasShot.status === "completed" ||
                          workflow?.status !== "approved"
                        }
                        onClick={() => void generateShot()}
                        type="button"
                      >
                        {isWorking || activeJob
                          ? copy.generating
                          : copy.generate}
                      </button>
                    </div>
                    {estimate ? (
                      <p className="mt-3 rounded-lg bg-[#1677ff]/[0.08] px-3 py-2 text-[12px] text-[#a8ddff]">
                        {t("estimatedCredits")}: {estimate.credits} · {estimate.provider}
                      </p>
                    ) : null}
                    {workflow?.status !== "approved" ? (
                      <p className="mt-3 rounded-lg border border-[#1677ff]/20 px-3 py-2 text-[12px] text-[#a8ddff]">
                        {copy.approvalRequired}
                      </p>
                    ) : null}
                  </div>
                  <section className="mt-5 rounded-2xl border border-white/[0.07] p-4">
                    <p className="mb-3 text-[12px] font-semibold text-white/38">
                      {copy.takes}
                    </p>
                    <AssetResultList
                      copy={copy}
                      takeNumbers
                      assets={assets.filter(
                        (asset) =>
                          asset.shot_id === canvasShot.id &&
                          !["export", "cover"].includes(asset.kind),
                      )}
                      onDelete={(asset) => void deleteProjectAsset(asset)}
                      onOpen={(asset) =>
                        setSelectedCanvas({ kind: "asset", assetId: asset.id })
                      }
                      onSelect={(assetId) =>
                        void setSelectedAsset("shot", canvasShot.id, assetId)
                      }
                      selectedAssetId={
                        selectedResourceAssets[`shot:${canvasShot.id}`]
                      }
                    />
                  </section>
                </article>
              ) : null}

              {selectedCanvas.kind === "asset" && selectedAsset ? (
                <article className="mx-auto max-w-4xl px-6 py-8 sm:px-10">
                  <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-black/30">
                    {selectedAsset.content_type.startsWith("video/") ? (
                      <video
                        className="max-h-[65vh] w-full bg-black"
                        controls
                        playsInline
                        src={mediaUrl(selectedAsset.content_url)}
                      />
                    ) : selectedAsset.content_type.startsWith("image/") ? (
                      <img
                        alt={selectedAsset.filename}
                        className="max-h-[65vh] w-full object-contain"
                        src={mediaUrl(selectedAsset.content_url)}
                      />
                    ) : (
                      <div className="grid min-h-80 place-items-center">
                        <FileText className="h-12 w-12 text-white/18" />
                      </div>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3">
                    <button
                      aria-label={copy.copyId}
                      className="flex min-w-0 items-center gap-1.5 rounded-lg px-2 py-1.5 font-mono text-[13px] text-white/58 hover:bg-white/[0.05] hover:text-white"
                      onClick={() =>
                        void navigator.clipboard?.writeText(selectedAsset.id)
                      }
                      title={copy.copyId}
                      type="button"
                    >
                      <span className="truncate">
                        @{selectedAsset.id.slice(0, 8)}
                      </span>
                      <Copy className="h-3 w-3" />
                    </button>
                    <div className="flex items-center gap-1.5">
                      <a
                        aria-label={copy.download}
                        className="grid size-8 place-items-center rounded-lg border border-white/[0.09] text-white/45 hover:text-white"
                        download={selectedAsset.filename}
                        href={mediaUrl(selectedAsset.content_url)}
                        title={copy.download}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        aria-label={copy.deleteAsset}
                        className="grid size-8 place-items-center rounded-lg border border-white/[0.09] text-white/38 hover:border-red-400/30 hover:text-red-300"
                        onClick={() => void deleteProjectAsset(selectedAsset)}
                        title={copy.deleteAsset}
                        type="button"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                  {selectedAsset.kind === "export" ? (
                    <section className="mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.018] p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-[12px] font-semibold text-[#6eb8ff]">
                            {locale.startsWith("zh")
                              ? "交付版本"
                              : "Delivery version"}
                          </p>
                          <p className="mt-2 max-w-2xl text-[13px] leading-6 text-white/40">
                            {locale.startsWith("zh")
                              ? "选择输出画幅，添加配音或配乐与逐行字幕，再生成新的成片版本。"
                              : "Choose output frames, add a soundtrack or voice-over and line-by-line captions, then create a new cut."}
                          </p>
                        </div>
                        <Film className="h-5 w-5 shrink-0 text-[#4facff]" />
                      </div>
                      <div className="mt-4 flex flex-wrap gap-2">
                        {(["21:9", "16:9", "9:16", "1:1"] as const).map(
                          (ratio) => {
                            const selected =
                              deliveryAspectRatios.includes(ratio);
                            return (
                              <button
                                aria-pressed={selected}
                                className={cn(
                                  "rounded-lg border px-3 py-2 text-[12px] transition",
                                  selected
                                    ? "border-[#1677ff]/30 bg-[#1677ff]/[0.08] text-[#9bdcff]"
                                    : "border-white/[0.08] text-white/38 hover:text-white/68",
                                )}
                                key={ratio}
                                onClick={() =>
                                  setDeliveryAspectRatios((current) =>
                                    current.includes(ratio)
                                      ? current.filter(
                                          (value) => value !== ratio,
                                        )
                                      : [...current, ratio],
                                  )
                                }
                                type="button"
                              >
                                {ratio}
                              </button>
                            );
                          },
                        )}
                      </div>
                      <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <label className="text-[12px] text-white/38">
                          <span>
                            {locale.startsWith("zh")
                              ? "配乐 / 配音"
                              : "Soundtrack / voice-over"}
                          </span>
                          <select
                            aria-label={
                              locale.startsWith("zh")
                                ? "配乐或配音素材"
                                : "Soundtrack or voice-over"
                            }
                            className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-[13px] text-white/72 outline-none"
                            onChange={(event) =>
                              setDeliverySoundtrackId(event.target.value)
                            }
                            value={deliverySoundtrackId}
                          >
                            <option value="">
                              {locale.startsWith("zh")
                                ? "无配乐 / 配音"
                                : "No soundtrack or voice-over"}
                            </option>
                            {assets
                              .filter(
                                (asset) =>
                                  asset.content_type.startsWith("audio/") &&
                                  asset.kind !== "export",
                              )
                              .map((asset) => (
                                <option key={asset.id} value={asset.id}>
                                  {asset.filename}
                                </option>
                              ))}
                          </select>
                        </label>
                        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/[0.09] px-3 py-2.5 text-[12px] text-white/60 hover:border-[#1677ff]/35 hover:text-white">
                          <Upload className="h-3.5 w-3.5 text-[#4facff]" />
                          {locale.startsWith("zh") ? "上传音频" : "Upload audio"}
                          <input
                            accept="audio/mpeg,audio/wav"
                            aria-label={
                              locale.startsWith("zh")
                                ? "上传配乐或配音"
                                : "Upload soundtrack or voice-over"
                            }
                            className="hidden"
                            onChange={(event) => {
                              const file = event.target.files?.[0];
                              event.currentTarget.value = "";
                              if (!file) return;
                              void uploadVisionAsset(file).then((asset) => {
                                if (asset) setDeliverySoundtrackId(asset.id);
                              });
                            }}
                            type="file"
                          />
                        </label>
                      </div>
                      <label className="mt-3 block text-[12px] text-white/38">
                        <span>{locale.startsWith("zh") ? "字幕" : "Captions"}</span>
                        <textarea
                          aria-label={
                            locale.startsWith("zh") ? "逐行字幕" : "Captions"
                          }
                          className="mt-2 min-h-24 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[13px] leading-6 text-white/70 outline-none focus:border-[#1677ff]/40"
                          onChange={(event) =>
                            setDeliveryCaptions(event.target.value)
                          }
                          placeholder={
                            locale.startsWith("zh")
                              ? "每一行会按成片时长均匀分配为一条字幕。"
                              : "Each line becomes a caption segment, timed evenly across the cut."
                          }
                          value={deliveryCaptions}
                        />
                      </label>
                      <div className="mt-3 flex justify-end">
                        <button
                          className="rounded-xl bg-[#1677ff] px-4 py-2.5 text-[13px] font-semibold text-white disabled:opacity-35"
                          disabled={
                            isExporting || deliveryAspectRatios.length === 0
                          }
                          onClick={() =>
                            void exportProject({
                              aspectRatios: deliveryAspectRatios,
                              soundtrackAssetId:
                                deliverySoundtrackId || null,
                              captions: deliveryCaptions,
                            })
                          }
                          type="button"
                        >
                          {isExporting
                            ? locale.startsWith("zh")
                              ? "生成中"
                              : "Creating"
                            : locale.startsWith("zh")
                              ? "生成版本"
                              : "Create version"}
                        </button>
                      </div>
                    </section>
                  ) : null}
                  {selectedAsset.kind === "export" ? (
                    <section className="mt-5 rounded-2xl border border-white/[0.07] bg-white/[0.018] p-5">
                      <div className="flex items-start justify-between gap-4">
                        <div>
                          <p className="text-[12px] font-semibold text-[#6eb8ff]">
                            {locale.startsWith("zh")
                              ? "终版视觉评估"
                              : "Final Cut review"}
                          </p>
                          <p className="mt-2 max-w-2xl text-[13px] leading-6 text-white/40">
                            {locale.startsWith("zh")
                              ? "选择视觉评估模型与指标，在发布前检查成片。"
                              : "Choose a visual evaluator and quality metrics before publishing."}
                          </p>
                        </div>
                        <ScanSearch className="h-5 w-5 shrink-0 text-[#4facff]" />
                      </div>
                      {visualReviewModels.length === 0 ? (
                        <p className="mt-4 rounded-xl border border-white/[0.07] px-3 py-3 text-[13px] text-white/38">
                          {locale.startsWith("zh")
                            ? "尚未配置视觉评估模型。"
                            : "No visual evaluator is configured."}
                        </p>
                      ) : (
                        <>
                          <div className="mt-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                            <label className="text-[12px] text-white/38">
                              <span>{locale.startsWith("zh") ? "评估模型" : "Evaluator"}</span>
                              <select
                                className="mt-2 w-full rounded-xl border border-white/[0.09] bg-[#11100d] px-3 py-2 text-[13px] text-white/72 outline-none"
                                onChange={(event) =>
                                  setVisualReviewModel(event.target.value)
                                }
                                value={visualReviewModel}
                              >
                                {visualReviewModels.map((model) => (
                                  <option key={model.id} value={model.id}>
                                    {model.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <button
                              className="flex items-center justify-center gap-2 rounded-xl bg-[#1677ff] px-4 py-2.5 text-[13px] font-semibold text-white disabled:opacity-35"
                              disabled={
                                isReviewing ||
                                !visualReviewModel ||
                                visualReviewMetrics.length === 0
                              }
                              onClick={() => void runVisualReview()}
                              type="button"
                            >
                              {isReviewing ? (
                                <LoaderCircle className="h-4 w-4 animate-spin" />
                              ) : (
                                <ScanSearch className="h-4 w-4" />
                              )}
                              {isReviewing
                                ? locale.startsWith("zh")
                                  ? "评估中"
                                  : "Reviewing"
                                : locale.startsWith("zh")
                                  ? "开始评估"
                                  : "Run review"}
                            </button>
                          </div>
                          <div className="mt-3 flex flex-wrap gap-2">
                            {(
                              Object.keys(
                                visualMetricLabels,
                              ) as VisualReviewMetricKey[]
                            ).map((metric) => {
                              const selected =
                                visualReviewMetrics.includes(metric);
                              return (
                                <button
                                  aria-pressed={selected}
                                  className={cn(
                                    "rounded-lg border px-3 py-2 text-[12px] transition",
                                    selected
                                      ? "border-[#1677ff]/30 bg-[#1677ff]/[0.08] text-[#9bdcff]"
                                      : "border-white/[0.08] text-white/38 hover:text-white/68",
                                  )}
                                  key={metric}
                                  onClick={() =>
                                    setVisualReviewMetrics((current) =>
                                      current.includes(metric)
                                        ? current.filter(
                                            (value) => value !== metric,
                                          )
                                        : [...current, metric],
                                    )
                                  }
                                  type="button"
                                >
                                  {visualMetricLabels[metric]}
                                </button>
                              );
                            })}
                          </div>
                          {visualReviewError ? (
                            <p className="mt-4 rounded-xl border border-red-400/15 bg-red-400/[0.045] px-3 py-2 text-[12px] text-red-200/75">
                              {visualReviewError}
                            </p>
                          ) : null}
                          {visualReview ? (
                            <div className="mt-4 rounded-xl border border-white/[0.07] p-4">
                              <div className="flex items-end gap-3">
                                <strong className="font-display text-4xl leading-none text-white/88">
                                  {visualReview.overall_score}
                                </strong>
                                <span className="pb-1 text-[12px] text-white/35">
                                  {locale.startsWith("zh")
                                    ? "视觉综合分"
                                    : "Visual score"}
                                </span>
                              </div>
                              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                                {visualReview.metrics.map((metric) => (
                                  <div
                                    className="rounded-xl border border-white/[0.07] p-3"
                                    key={metric.key}
                                  >
                                    <div className="flex items-center justify-between gap-3 text-[12px]">
                                      <span>{visualMetricLabels[metric.key]}</span>
                                      <span className="text-[#8fdcff]">
                                        {metric.score}
                                      </span>
                                    </div>
                                    <p className="mt-2 text-[12px] leading-5 text-white/36">
                                      {metric.rationale}
                                    </p>
                                  </div>
                                ))}
                              </div>
                              <p className="mt-3 text-[13px] leading-6 text-white/48">
                                {visualReview.summary}
                              </p>
                            </div>
                          ) : null}
                        </>
                      )}
                    </section>
                  ) : null}
                </article>
              ) : null}

              {actionError ? (
                <p
                  aria-live="polite"
                  className="mx-auto mt-3 max-w-4xl px-6 text-[12px] text-red-300 sm:px-10"
                >
                  {actionError}
                </p>
              ) : null}

              {exportedAssets.length > 0 ? (
                <section className="mx-auto mt-5 max-w-4xl px-6 pb-10 sm:px-10">
                  <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.04] p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <h2 className="text-[13px] font-semibold">{copy.exportReady}</h2>
                        <p className="mt-1 text-[11px] text-white/32">
                          {exportedAssets.length} {t("exportVariants")}
                        </p>
                      </div>
                      {exportCover ? (
                        <img
                          alt={t("exportCover")}
                          className="h-14 w-20 rounded-lg object-cover"
                          src={mediaUrl(exportCover.content_url)}
                        />
                      ) : null}
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      {exportedAssets.map((asset) => (
                        <div className="flex items-center gap-1" key={asset.id}>
                          <a
                            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.09] px-3 py-2 text-[11px] text-white/62 hover:border-white/20 hover:text-white"
                            download={asset.filename}
                            href={mediaUrl(asset.content_url)}
                          >
                            <Download className="h-3.5 w-3.5" />
                            {asset.filename}
                          </a>
                          <button
                            aria-label={`${copy.share} ${asset.filename}`}
                            className="grid size-8 place-items-center rounded-lg border border-white/[0.09] text-white/45 hover:text-white disabled:opacity-35"
                            disabled={isSharing}
                            onClick={() => void shareExport(asset)}
                            type="button"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            aria-label={`${copy.publish} ${asset.filename}`}
                            className="grid size-8 place-items-center rounded-lg border border-white/[0.09] text-white/45 hover:border-[#1677ff]/35 hover:text-white"
                            onClick={() => openPublishDialog(asset)}
                            type="button"
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    {shareLink ? (
                      <label className="mt-3 block text-[11px] text-white/38">
                        <span>{t("shareReady")}</span>
                        <input
                          className="mt-2 w-full rounded-lg border border-white/[0.09] bg-black/20 px-3 py-2 text-white/70"
                          readOnly
                          value={mediaUrl(shareLink.share_url)}
                        />
                      </label>
                    ) : null}
                  </div>
                </section>
              ) : null}
            </div>
          </section>

          <aside
            className={cn(
              "relative min-h-0 flex-col border-l border-white/[0.07] bg-[#0d0c0a]/[0.76] backdrop-blur-lg xl:flex",
              mobilePanel === "agent" ? "flex" : "hidden",
            )}
          >
            <button
              aria-label="Resize agent pane"
              className="absolute -left-1 top-0 z-20 hidden h-full w-2 cursor-col-resize bg-transparent xl:block"
              onPointerDown={(event) => beginPaneResize("agent", event)}
              type="button"
            />
            {agentPanelCollapsed ? (
              <>
                <div
                  className="grid h-[88px] shrink-0 place-items-center border-b border-white/[0.07] bg-[#0d0c0a]/[0.96]"
                  data-testid="workspace-header-agents"
                >
                  <button
                    aria-label={copy.expandAgents}
                    className="grid size-8 place-items-center rounded-lg text-[#4facff] hover:bg-[#1677ff]/10"
                    onClick={() => setAgentPanelCollapsed(false)}
                    type="button"
                  >
                    <PanelRightOpen className="h-4 w-4" />
                  </button>
                </div>
                <button
                  className="mt-3 grid place-items-center gap-3 rounded-xl px-2 py-3 text-[#4facff] hover:bg-[#1677ff]/10"
                  onClick={() => setAgentPanelCollapsed(false)}
                  type="button"
                >
                  <Sparkles className="h-5 w-5" />
                  <span className="[writing-mode:vertical-rl] text-[13px] tracking-[0.08em]">
                    {copy.agent}
                  </span>
                </button>
              </>
            ) : null}
            <div
              className={cn(
                "flex min-h-0 flex-1 flex-col",
                agentPanelCollapsed && "hidden",
              )}
            >
            <div
              className="flex h-[88px] shrink-0 items-center justify-between border-b border-white/[0.07] bg-[#0d0c0a]/[0.96] px-4"
              data-testid="workspace-header-agents"
            >
              <span className="flex items-center gap-2 text-[12px] font-medium text-white/82">
                <span className="grid size-6 place-items-center rounded-lg bg-[#1677ff]/15 text-[#7bc6ff]">
                  <Sparkles className="h-3.5 w-3.5" />
                </span>
                {copy.agent}
              </span>
              <button
                aria-label={copy.collapseAgents}
                className="grid size-8 place-items-center rounded-lg text-[#4facff] hover:bg-[#1677ff]/10"
                onClick={() => setAgentPanelCollapsed(true)}
                type="button"
              >
                <PanelRightClose className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-5">
              {messages.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 text-[15px] leading-7 text-white/58">
                  {t("agentIntro")}
                </div>
              ) : (
                messages.map((message) => (
                  <div
                    className={cn(
                      "rounded-2xl px-4 py-3 text-[15px] leading-7",
                      message.role === "user"
                        ? "ml-8 border border-[#1677ff]/20 bg-[#1677ff]/[0.075] text-white/78"
                        : "mr-3 border border-white/[0.07] bg-white/[0.02] text-white/52",
                    )}
                    key={message.id}
                  >
                    {message.role === "user" ? (
                      message.content
                    ) : (
                      <StreamingText
                        animate={streamingMessageIds.has(message.id)}
                        onComplete={() => finishAssistantStream(message.id)}
                        text={message.content}
                      />
                    )}
                  </div>
                ))
              )}
              {workflow?.stage === "ready" ? (
                <div className="rounded-2xl border border-emerald-400/20 bg-emerald-400/[0.045] px-4 py-3 text-[15px] leading-7 text-emerald-200/75">
                  {copy.readyMessage}
                </div>
              ) : null}
              {agentActivities.length > 0 ? (
                <AgentActivityTrace
                  activities={agentActivities}
                  isWorking={isWorking}
                  locale={locale}
                />
              ) : pendingDecision ? (
                <div
                  aria-live="polite"
                  className="mr-3 flex animate-pulse items-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-3 text-[15px] leading-7 text-white/52"
                  data-testid="agent-thinking"
                >
                  <LoaderCircle className="h-4 w-4 shrink-0 animate-spin text-[#4facff]" />
                  {pendingDecision}
                </div>
              ) : null}
              {canEdit &&
            workflow?.status === "awaiting_approval" &&
            workflow.stage !== "ready" ? (
              <div className="mr-3">
                <ApprovalCard
                  copy={copy}
                  customOpen={customDecisionOpen}
                  customValue={customDecision}
                  isWorking={isWorking}
                  onCustomOpen={() => setCustomDecisionOpen((current) => !current)}
                  onCustomValue={setCustomDecision}
                  onDecision={(choice, instruction) =>
                    void decideWorkflow(choice, instruction)
                  }
                  stage={workflow.stage}
                />
              </div>
            ) : null}
              <div ref={messagesEndRef} />
            </div>
            <div className="shrink-0 border-t border-white/[0.07] p-3">
              <label className="block rounded-2xl border border-white/[0.09] bg-white/[0.025] p-3 focus-within:border-[#1677ff]/35">
                <span className="sr-only">{t("agent")}</span>
                <textarea
                  className="min-h-16 w-full resize-none bg-transparent text-[15px] leading-7 text-white outline-none placeholder:text-white/28"
                  disabled={!canEdit}
                  onChange={(event) => setMessageDraft(event.target.value)}
                  placeholder={copy.chatPlaceholder}
                  value={messageDraft}
                />
                <span className="flex items-center justify-end">
                  <button
                    aria-label={copy.send}
                    className="grid size-8 place-items-center rounded-xl bg-[#1677ff] text-white disabled:opacity-35"
                    disabled={!canEdit || !messageDraft.trim() || isWorking}
                    onClick={() => void sendMessage()}
                    type="button"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                </span>
              </label>
            </div>
            </div>
          </aside>
        </div>

        <nav
          className={cn(
            "grid border-t border-white/[0.07] bg-[#0d0c0a] xl:hidden",
            embedded ? "grid-cols-3" : "grid-cols-4",
          )}
        >
          {[
            ...(!embedded
              ? [
                  {
                    id: "history" as const,
                    label: copy.recent,
                    icon: MessageSquareText,
                  },
                ]
              : []),
            { id: "assets" as const, label: copy.assets, icon: Layers3 },
            { id: "canvas" as const, label: t("canvas"), icon: Film },
            { id: "agent" as const, label: t("agent"), icon: Sparkles },
          ].map(({ id, label, icon: Icon }) => (
            <button
              className={cn(
                "flex flex-col items-center gap-1 py-2.5 text-[10px]",
                mobilePanel === id ? "text-[#6eb8ff]" : "text-white/30",
              )}
              key={id}
              onClick={() => setMobilePanel(id)}
              type="button"
            >
              <Icon className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      </section>

      {mobilePanel === "history" ? (
        <div className="fixed inset-0 z-40 flex bg-black/60 backdrop-blur-sm xl:hidden">
          <WorkspaceHistory
            activeProjectId={project.id}
            collapsed={false}
            draggingThreadId={draggingThreadId}
            locale={locale}
            onBeginDrag={beginThreadDrag}
            onDeleteFolder={(folder) => void deleteFolder(folder)}
            onDrop={dropThread}
            onNewFolder={() => {
              setRenamingFolder(null);
              setFolderName("");
              setFolderDialogOpen(true);
            }}
            onRenameFolder={(folder) => {
              setRenamingFolder(folder);
              setFolderName(folder.name);
              setFolderDialogOpen(true);
            }}
            onToggleCollapsed={() => setMobilePanel("canvas")}
            onToggleFolder={(folderId) =>
              setOpenFolders((current) =>
                current.includes(folderId)
                  ? current.filter((id) => id !== folderId)
                  : [...current, folderId],
              )
            }
            openFolders={openFolders}
            workspace={workspace}
          />
        </div>
      ) : null}

      {folderDialogOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setFolderDialogOpen(false);
              setRenamingFolder(null);
            }
          }}
        >
          <form
            aria-label={renamingFolder ? copy.rename : copy.newFolder}
            className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#15130f] p-5"
            onSubmit={(event) => void saveFolder(event)}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-semibold">
                {renamingFolder ? copy.rename : copy.newFolder}
              </h2>
              <button
                aria-label={copy.cancel}
                className="grid size-8 place-items-center rounded-lg text-white/35 hover:bg-white/[0.06] hover:text-white"
                onClick={() => {
                  setFolderDialogOpen(false);
                  setRenamingFolder(null);
                }}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-5 block text-[12px] text-white/45">
              {copy.folderName}
              <input
                autoFocus
                className="mt-2 w-full rounded-xl border border-white/[0.09] bg-black/20 px-4 py-3 text-white outline-none focus:border-[#1677ff]/40"
                maxLength={120}
                onChange={(event) => setFolderName(event.target.value)}
                required
                value={folderName}
              />
            </label>
            <button
              className="mt-4 w-full rounded-xl bg-[#1677ff] px-4 py-2.5 text-[12px] font-semibold text-white disabled:opacity-35"
              disabled={!folderName.trim()}
              type="submit"
            >
              {copy.save}
            </button>
          </form>
        </div>
      ) : null}

      {backendErrorOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) dismissBackendError();
          }}
        >
          <div
            aria-labelledby="backend-error-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-[#1677ff]/25 bg-[#15120e] p-6 shadow-[0_28px_90px_rgba(0,0,0,0.55)]"
            role="dialog"
          >
            <div className="flex items-start gap-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#1677ff]/12 text-[#7bc6ff]">
                <TriangleAlert className="h-5 w-5" />
              </span>
              <div>
                <h2
                  className="text-xl font-semibold text-white"
                  id="backend-error-title"
                >
                  {locale.startsWith("zh")
                    ? "无法继续"
                    : "Unable to continue"}
                </h2>
                <p className="mt-2 text-[13px] leading-6 text-white/48">
                  {locale.startsWith("zh")
                    ? "操作没有完成。请根据下方提示调整项目后重试。"
                    : "The action did not complete. Follow the message below, adjust the project, and try again."}
                </p>
              </div>
            </div>
            {backendErrorMessage ? (
              <p className="mt-4 whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-black/20 px-3 py-3 text-[12px] leading-6 text-white/58">
                {backendErrorMessage}
              </p>
            ) : null}
            <div className="mt-6 flex justify-end gap-2">
              <button
                className="rounded-lg border border-white/[0.1] px-4 py-2.5 text-[12px] font-medium text-white/58 hover:text-white"
                onClick={dismissBackendError}
                type="button"
              >
                {t("dismiss")}
              </button>
              {backendRetryRef.current ? (
                <button
                  autoFocus
                  className="rounded-lg bg-[#1677ff] px-4 py-2.5 text-[12px] font-semibold text-white"
                  onClick={retryBackendRequest}
                  type="button"
                >
                  {locale.startsWith("zh") ? "重试" : "Try again"}
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {generationNotice ? (
        <div
          aria-live="polite"
          className="fixed bottom-6 right-6 z-50 rounded-xl border border-emerald-400/25 bg-[#0f1a14]/95 px-4 py-3 text-[13px] text-emerald-200 shadow-xl"
        >
          {generationNotice}
        </div>
      ) : null}
      {generationErrorOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setGenerationErrorOpen(false);
          }}
        >
          <div
            aria-labelledby="generation-error-title"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl border border-white/[0.12] bg-[#15120e] p-6"
            role="dialog"
          >
            <h2 id="generation-error-title" className="text-xl font-semibold">
              {generationFailureText(generationErrorTarget)}
            </h2>
            {generationErrorMessage ? (
              <p className="mt-3 whitespace-pre-wrap text-[12px] leading-6 text-white/48">
                {generationErrorMessage}
              </p>
            ) : null}
            <button
              autoFocus
              className="mt-6 rounded-lg bg-[#1677ff] px-5 py-2.5 text-[12px] font-semibold text-white"
              onClick={() => setGenerationErrorOpen(false)}
              type="button"
            >
              {t("dismiss")}
            </button>
          </div>
        </div>
      ) : null}

      {shareDialogOpen ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) {
              setShareDialogOpen(false);
            }
          }}
        >
          <section
            aria-labelledby="collaboration-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[#15120e] p-6"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  className="text-xl font-semibold text-white"
                  id="collaboration-title"
                >
                  {copy.shareTitle}
                </h2>
              </div>
              <button
                aria-label={copy.cancel}
                className="grid size-8 place-items-center rounded-lg text-white/35 hover:bg-white/[0.06] hover:text-white"
                onClick={() => setShareDialogOpen(false)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-5 block text-[12px] text-white/42">
              <span>{copy.inviteEmail}</span>
              <span className="mt-2 flex items-center gap-2 rounded-xl border border-white/[0.09] bg-white/[0.025] px-3">
                <Mail className="h-4 w-4 text-[#4facff]" />
                <input
                  aria-label={copy.inviteEmail}
                  className="min-w-0 flex-1 bg-transparent py-3 text-[15px] text-white outline-none"
                  onChange={(event) => setShareEmail(event.target.value)}
                  placeholder="name@example.com"
                  type="email"
                  value={shareEmail}
                />
              </span>
            </label>
            <div className="relative mt-4">
              <span className="text-[12px] text-white/42">{copy.shareAccess}</span>
              <button
                aria-expanded={sharePermissionOpen}
                aria-haspopup="listbox"
                aria-label={copy.shareAccess}
                className="mt-2 flex w-full items-center justify-between rounded-xl border border-white/[0.09] bg-[#0f0e0c] px-3 py-3 text-left text-[15px] text-white transition hover:border-[#1677ff]/30"
                onClick={() => setSharePermissionOpen((current) => !current)}
                type="button"
              >
                <span>
                  {sharePermission === "view" ? copy.canView : copy.canEdit}
                </span>
                <ChevronDown
                  aria-hidden="true"
                  className={cn(
                    "h-4 w-4 text-white/38 transition",
                    sharePermissionOpen && "rotate-180",
                  )}
                />
              </button>
              {sharePermissionOpen ? (
                <div
                  className="absolute left-0 right-0 top-[calc(100%+6px)] z-20 grid gap-1 rounded-xl border border-white/[0.1] bg-[#17150f] p-1.5 shadow-2xl shadow-black/50"
                  role="listbox"
                >
                  {(["view", "edit"] as const).map((permission) => (
                    <button
                      aria-selected={sharePermission === permission}
                      className={cn(
                        "flex items-center justify-between rounded-lg px-3 py-2.5 text-left text-[14px] transition",
                        sharePermission === permission
                          ? "bg-[#1677ff]/15 text-[#9bd8ff]"
                          : "text-white/62 hover:bg-white/[0.05] hover:text-white",
                      )}
                      key={permission}
                      onClick={() => {
                        setSharePermission(permission);
                        setSharePermissionOpen(false);
                      }}
                      role="option"
                      type="button"
                    >
                      {permission === "view" ? copy.canView : copy.canEdit}
                      {sharePermission === permission ? (
                        <Check className="h-4 w-4" />
                      ) : null}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <button
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1677ff] px-4 py-3 text-[13px] font-semibold text-white disabled:opacity-35"
              disabled={isSharing}
              onClick={() => void createCollaborationLink()}
              type="button"
            >
              {isSharing ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              {copy.createLink}
            </button>
            {collaborationLink ? (
              <div className="mt-5 rounded-xl border border-[#1677ff]/25 bg-[#1677ff]/[0.06] p-3">
                <p className="text-[12px] text-white/46">
                  {copy.linkAccess}
                  {" · "}
                  {collaborationLink.permission === "edit"
                    ? copy.canEdit
                    : copy.canView}
                </p>
                <input
                  aria-label={copy.collaborationLink}
                  className="mt-3 w-full rounded-lg border border-white/[0.09] bg-black/25 px-3 py-2 text-[12px] text-white/68"
                  readOnly
                  value={collaborationLink.share_url}
                />
                <div className="mt-3 flex gap-2">
                  <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-white/[0.1] px-3 py-2 text-[12px] text-white/65 hover:text-white"
                    onClick={() => void copyCollaborationLink()}
                    type="button"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    {shareCopied ? copy.copied : copy.copyLink}
                  </button>
                  <a
                    className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-white/[0.08] px-3 py-2 text-[12px] text-white/65 hover:text-white"
                    href={collaborationLink.share_url}
                    rel="noreferrer"
                    target="_blank"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {copy.openLink}
                  </a>
                </div>
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {publishAsset ? (
        <div
          className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setPublishAsset(null);
          }}
        >
          <form
            aria-labelledby="publish-final-cut-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl border border-white/[0.12] bg-[#15120e] p-6"
            onSubmit={(event) => void publishFinalCut(event)}
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <h2
                className="text-xl font-semibold text-white"
                id="publish-final-cut-title"
              >
                {copy.publishTitle}
              </h2>
              <button
                aria-label={copy.cancel}
                className="grid size-8 place-items-center rounded-lg text-white/35 hover:bg-white/[0.06] hover:text-white"
                onClick={() => setPublishAsset(null)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <label className="mt-5 block text-[12px] text-white/42">
              <span>{copy.titleLabel}</span>
              <input
                aria-label={`${copy.publish}${copy.titleLabel}`}
                className="mt-2 w-full rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] text-white outline-none"
                maxLength={200}
                onChange={(event) => setPublishTitleDraft(event.target.value)}
                required
                value={publishTitleDraft}
              />
            </label>
            <label className="mt-4 block text-[12px] text-white/42">
              <span>{copy.publishPrompt}</span>
              <textarea
                aria-label={copy.publishedPrompt}
                className="mt-2 min-h-28 w-full resize-y rounded-xl border border-white/[0.09] bg-white/[0.025] px-3 py-3 text-[15px] leading-7 text-white outline-none"
                onChange={(event) => setPublishPromptDraft(event.target.value)}
                value={publishPromptDraft}
              />
            </label>
            {publishMessage ? (
              <p className="mt-4 rounded-lg bg-emerald-400/10 px-3 py-2 text-[12px] text-emerald-200">
                {publishMessage}
              </p>
            ) : null}
            <button
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1677ff] px-4 py-3 text-[13px] font-semibold text-white disabled:opacity-35"
              disabled={isWorking || !publishTitleDraft.trim()}
              type="submit"
            >
              <Send className="h-4 w-4" />
              {copy.publish}
            </button>
          </form>
        </div>
      ) : null}

      {timelineOpen ? (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-black/65 p-4 backdrop-blur-sm">
          <section className="max-h-[88dvh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-white/10 bg-[#11100d] p-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#7bc6ff]">
                  {locale.startsWith("zh") ? "时间线编辑器" : "Timeline editor"}
                </p>
                <h2 className="mt-1 text-lg font-semibold">
                  {timeline ? `v${timeline.version} · ${timeline.checksum.slice(0, 8)}` : "Timeline"}
                </h2>
              </div>
              <button
                aria-label={locale.startsWith("zh") ? "关闭时间线" : "Close timeline"}
                className="grid size-8 place-items-center rounded-lg border border-white/10 text-white/55 hover:text-white"
                onClick={() => setTimelineOpen(false)}
                type="button"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {timelineError ? (
              <p className="mt-3 rounded-lg border border-red-400/20 bg-red-400/10 px-3 py-2 text-[12px] text-red-200">
                {timelineError}
              </p>
            ) : null}
            {timelineBusy && !timeline ? (
              <p className="mt-6 text-[13px] text-white/45">
                {locale.startsWith("zh") ? "正在加载…" : "Loading…"}
              </p>
            ) : null}
            {timeline ? (
              <>
                <div className="mt-5 space-y-3">
                  {timeline.spec.tracks.map((track) => (
                    <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3" key={track.id}>
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-[0.12em] text-white/35">
                        <span>{track.type}</span>
                        <span>{track.clips.length} clips</span>
                      </div>
                      <div className="mt-2 flex min-h-8 gap-1 overflow-x-auto">
                        {track.clips.map((clip, clipIndex) => (
                          <div className="flex items-center gap-1" key={clip.id}>
                            <button
                              aria-label="Regenerate clip"
                              className="rounded border border-white/10 px-1.5 py-1 text-[11px] text-white/55 disabled:opacity-25"
                              disabled={timelineBusy}
                              onClick={() => void regenerateTimelineClip(clip.id)}
                              type="button"
                            >
                              ↻
                            </button>
                            <button
                              aria-label="Move clip earlier"
                              className="rounded border border-white/10 px-1.5 py-1 text-[11px] text-white/55 disabled:opacity-25"
                              disabled={timelineBusy || clipIndex === 0}
                              onClick={() => void moveTimelineClip(track.id, clip.id, -1)}
                              type="button"
                            >
                              ←
                            </button>
                            <div
                              className="flex min-w-24 items-center rounded-md border border-[#1677ff]/25 bg-[#1677ff]/10 px-2 py-1 text-[11px] text-[#b9e1ff]"
                              title={`${clip.source.type} · ${clip.start}s–${clip.start + clip.duration}s`}
                            >
                              {clip.source.text || clip.source.type}
                              <span className="ml-2 text-white/35">{clip.duration.toFixed(1)}s</span>
                            </div>
                            <button
                              aria-label="Move clip later"
                              className="rounded border border-white/10 px-1.5 py-1 text-[11px] text-white/55 disabled:opacity-25"
                              disabled={timelineBusy || clipIndex === track.clips.length - 1}
                              onClick={() => void moveTimelineClip(track.id, clip.id, 1)}
                              type="button"
                            >
                              →
                            </button>
                            <button
                              aria-label="Shorten clip"
                              className="rounded border border-white/10 px-1.5 py-1 text-[11px] text-white/55 disabled:opacity-25"
                              disabled={timelineBusy || clip.duration <= 0.1}
                              onClick={() => void trimTimelineClip(track.id, clip.id, -0.5)}
                              type="button"
                            >
                              −
                            </button>
                            <button
                              aria-label="Lengthen clip"
                              className="rounded border border-white/10 px-1.5 py-1 text-[11px] text-white/55 disabled:opacity-25"
                              disabled={timelineBusy}
                              onClick={() => void trimTimelineClip(track.id, clip.id, 0.5)}
                              type="button"
                            >
                              +
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
                {timelineReview ? (
                  <div className="mt-3 rounded-lg border border-white/10 bg-black/20 p-3 text-[11px] text-white/60">
                    <p className="mb-2 uppercase tracking-[0.12em] text-white/35">
                      {locale.startsWith("zh") ? "确定性审查" : "Deterministic review"}
                    </p>
                    <div className="space-y-1">
                      {timelineReview.checks.map((check) => (
                        <p key={check.name}>
                          <span className={check.status === "pass" ? "text-emerald-300" : check.status === "warn" ? "text-amber-300" : "text-red-300"}>
                            {check.status}
                          </span>{" "}
                          {check.name}: {check.detail}
                        </p>
                      ))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                      <span className="text-[11px] text-white/35">
                        {locale.startsWith("zh") ? "审查状态" : "Review state"}:
                        {" "}
                        {timelineReviewState?.status ?? "draft"}
                      </span>
                      <button
                        className="rounded border border-white/10 px-2 py-1 text-[11px] text-white/60"
                        onClick={() => void setTimelineReviewStatus("in_review")}
                        type="button"
                      >
                        {locale.startsWith("zh") ? "提交审查" : "In review"}
                      </button>
                      <button
                        className="rounded border border-emerald-400/30 px-2 py-1 text-[11px] text-emerald-300"
                        onClick={() => void setTimelineReviewStatus("approved")}
                        type="button"
                      >
                        {locale.startsWith("zh") ? "批准" : "Approve"}
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3">
                  <p className="text-[11px] uppercase tracking-[0.12em] text-white/35">
                    {locale.startsWith("zh") ? "评论" : "Comments"}
                  </p>
                  <div className="mt-2 space-y-2">
                    {timelineComments.map((comment) => (
                      <div className="flex items-start justify-between gap-2 text-[12px] text-white/60" key={comment.id}>
                        <p className={comment.resolved ? "line-through opacity-45" : ""}>
                          {comment.body}
                        </p>
                        {!comment.resolved ? (
                          <button
                            className="shrink-0 text-[11px] text-[#a8ddff]"
                            onClick={() => void resolveTimelineComment(comment.id)}
                            type="button"
                          >
                            {locale.startsWith("zh") ? "解决" : "Resolve"}
                          </button>
                        ) : null}
                      </div>
                    ))}
                    {timelineComments.length === 0 ? (
                      <p className="text-[11px] text-white/30">
                        {locale.startsWith("zh") ? "还没有评论。" : "No comments yet."}
                      </p>
                    ) : null}
                  </div>
                  <div className="mt-2 flex gap-2">
                    <input
                      className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[12px] text-white outline-none"
                      onChange={(event) => setTimelineCommentText(event.target.value)}
                      placeholder={locale.startsWith("zh") ? "写下评论…" : "Leave a comment…"}
                      value={timelineCommentText}
                    />
                    <button
                      className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] text-[#a8ddff] disabled:opacity-35"
                      disabled={!timelineCommentText.trim()}
                      onClick={() => void addTimelineComment()}
                      type="button"
                    >
                      {locale.startsWith("zh") ? "添加" : "Add"}
                    </button>
                  </div>
                </div>
                <div className="mt-5 flex flex-wrap items-end gap-2">
                  <label className="min-w-56 flex-1 text-[11px] text-white/38">
                    <span>{locale.startsWith("zh") ? "添加标题卡" : "Add title card"}</span>
                    <input
                      className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[13px] text-white outline-none"
                      onChange={(event) => setTimelineTitle(event.target.value)}
                      value={timelineTitle}
                    />
                  </label>
                  <button
                    className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] font-semibold text-[#a8ddff] disabled:opacity-35"
                    disabled={timelineBusy || !timelineTitle.trim()}
                    onClick={() => void addTimelineTitle()}
                    type="button"
                  >
                    <Plus className="mr-1 inline h-3.5 w-3.5" />
                    {locale.startsWith("zh") ? "添加" : "Add"}
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <label className="min-w-52 flex-1 text-[11px] text-white/38">
                    <span>{locale.startsWith("zh") ? "添加素材" : "Add asset"}</span>
                    <select
                      className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[13px] text-white outline-none"
                      onChange={(event) => setTimelineAssetId(event.target.value)}
                      value={timelineAssetId}
                    >
                      <option value="">{locale.startsWith("zh") ? "选择图片/视频/音频" : "Choose image / video / audio"}</option>
                      {assets
                        .filter((asset) =>
                          ["image/", "video/", "audio/"].some((prefix) =>
                            asset.content_type.startsWith(prefix),
                          ),
                        )
                        .map((asset) => (
                          <option key={asset.id} value={asset.id}>
                            {asset.filename} · {asset.content_type}
                          </option>
                        ))}
                    </select>
                  </label>
                  <button
                    className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] font-semibold text-[#a8ddff] disabled:opacity-35"
                    disabled={timelineBusy || !timelineAssetId}
                    onClick={() => void addTimelineAsset()}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "加入时间线" : "Add to timeline"}
                  </button>
                  <label className="min-w-44 text-[11px] text-white/38">
                    <span>{locale.startsWith("zh") ? "音乐" : "Music"}</span>
                    <select
                      className="mt-1 w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-[13px] text-white outline-none"
                      onChange={(event) => setTimelineMusicId(event.target.value)}
                      value={timelineMusicId}
                    >
                      {MUSIC_LIBRARY.map((track) => (
                        <option key={track.id} value={track.id}>{track.title}</option>
                      ))}
                    </select>
                  </label>
                  <button
                    className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] font-semibold text-[#a8ddff] disabled:opacity-35"
                    disabled={timelineBusy}
                    onClick={() => void addTimelineMusic()}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "加入音乐" : "Add music"}
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <button
                    className="rounded-lg border border-[#1677ff]/30 px-3 py-2 text-[12px] font-semibold text-[#a8ddff] disabled:opacity-35"
                    disabled={timelineBusy}
                    onClick={() => void previewTimeline()}
                    type="button"
                  >
                    {locale.startsWith("zh") ? "预览" : "Preview"}
                  </button>
                  <button
                    className="rounded-lg bg-[#1677ff] px-3 py-2 text-[12px] font-semibold text-white disabled:opacity-35"
                    disabled={timelineBusy}
                    onClick={() => void renderTimeline()}
                    type="button"
                  >
                    {timelineBusy ? (
                      <LoaderCircle className="mr-1 inline h-3.5 w-3.5 animate-spin" />
                    ) : null}
                    {locale.startsWith("zh") ? "渲染时间线" : "Render timeline"}
                  </button>
                </div>
              </>
            ) : null}
          </section>
        </div>
      ) : null}
    </main>
  );
}
