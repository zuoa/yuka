import { Suspense, lazy, useState } from "react";
import { Route, Routes } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { Layout } from "./components/Layout";
import { api } from "./lib/api";
import { TopicDetailPage } from "./pages/TopicDetailPage";
import { TopicHubPage } from "./pages/TopicHubPage";
import type { TopicSummary } from "./types";

const AdminPage = lazy(() =>
  import("./pages/AdminPage").then((m) => ({ default: m.AdminPage }))
);
const AdminLoginModal = lazy(() =>
  import("./components/AdminLoginModal").then((m) => ({ default: m.AdminLoginModal }))
);
const CommandSearchModal = lazy(() =>
  import("./components/CommandSearchModal").then((m) => ({ default: m.CommandSearchModal }))
);
const TopicRuleEditorModal = lazy(() =>
  import("./components/TopicRuleEditorModal").then((m) => ({ default: m.TopicRuleEditorModal }))
);
const VideoInspectorDrawer = lazy(() =>
  import("./components/VideoInspectorDrawer").then((m) => ({ default: m.VideoInspectorDrawer }))
);

function RouteLoadingFallback() {
  return (
    <div className="flex items-center justify-center py-28 text-ink-400">
      <Loader2 className="h-6 w-6 animate-spin" />
    </div>
  );
}

export default function App() {
  const [searchOpen, setSearchOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTopic, setEditingTopic] = useState<TopicSummary | null>(null);
  const [selectedVideo, setSelectedVideo] = useState<{
    videoId: number;
    topicId?: number | null;
  } | null>(null);

  const { data: adminMe } = useQuery({
    queryKey: ["admin-me"],
    queryFn: () => api.adminMe(),
    staleTime: 5 * 60_000,
  });
  const isAdmin = Boolean(adminMe?.authenticated);

  const { data: topics = [] } = useQuery({
    queryKey: ["topics"],
    queryFn: () => api.listTopics(false),
  });

  const { data: platformsResp } = useQuery({
    queryKey: ["platforms"],
    queryFn: () => api.listPlatforms(),
    enabled: isAdmin || editorOpen,
    staleTime: 10 * 60_000,
  });
  const platforms = platformsResp?.items || [];

  const openCreateTopic = () => {
    setEditingTopic(null);
    setEditorOpen(true);
  };

  const openEditTopic = (topic: TopicSummary) => {
    setEditingTopic(topic);
    setEditorOpen(true);
  };

  return (
    <Layout
      topics={topics}
      isAdmin={isAdmin}
      onOpenSearch={() => setSearchOpen(true)}
      onOpenLogin={() => setLoginOpen(true)}
    >
      <Routes>
        <Route
          path="/"
          element={
            <TopicHubPage
              topics={topics}
              isAdmin={isAdmin}
              onCreateTopic={openCreateTopic}
            />
          }
        />
        <Route
          path="/topics/:slug"
          element={
            <TopicDetailPage
              isAdmin={isAdmin}
              onSelectVideo={(videoId, topicId) => setSelectedVideo({ videoId, topicId })}
              onEditTopic={openEditTopic}
            />
          }
        />
        <Route
          path="/admin"
          element={
            <Suspense fallback={<RouteLoadingFallback />}>
              <AdminPage
                isAdmin={isAdmin}
                platforms={platforms}
                onOpenLogin={() => setLoginOpen(true)}
                onCreateTopic={openCreateTopic}
                onEditTopic={openEditTopic}
              />
            </Suspense>
          }
        />
      </Routes>

      {searchOpen && (
        <Suspense fallback={null}>
          <CommandSearchModal
            open={searchOpen}
            onClose={() => setSearchOpen(false)}
            onSelectVideo={(videoId) => setSelectedVideo({ videoId })}
          />
        </Suspense>
      )}

      {loginOpen && (
        <Suspense fallback={null}>
          <AdminLoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
        </Suspense>
      )}

      {editorOpen && (
        <Suspense fallback={null}>
          <TopicRuleEditorModal
            open={editorOpen}
            topic={editingTopic}
            platforms={platforms}
            onClose={() => setEditorOpen(false)}
          />
        </Suspense>
      )}

      {selectedVideo !== null && (
        <Suspense fallback={null}>
          <VideoInspectorDrawer
            videoId={selectedVideo.videoId}
            topicId={selectedVideo.topicId ?? null}
            isAdmin={isAdmin}
            onClose={() => setSelectedVideo(null)}
          />
        </Suspense>
      )}
    </Layout>
  );
}
