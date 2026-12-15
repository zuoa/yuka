import { useState } from "react";
import { Route, Routes } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AdminLoginModal } from "./components/AdminLoginModal";
import { CommandSearchModal } from "./components/CommandSearchModal";
import { Layout } from "./components/Layout";
import { TopicRuleEditorModal } from "./components/TopicRuleEditorModal";
import { VideoInspectorDrawer } from "./components/VideoInspectorDrawer";
import { api } from "./lib/api";
import { AdminPage } from "./pages/AdminPage";
import { TopicDetailPage } from "./pages/TopicDetailPage";
import { TopicHubPage } from "./pages/TopicHubPage";
import type { TopicSummary } from "./types";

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
  });
  const isAdmin = Boolean(adminMe?.authenticated);

  const { data: topics = [] } = useQuery({
    queryKey: ["topics"],
    queryFn: () => api.listTopics(false),
  });

  const { data: platformsResp } = useQuery({
    queryKey: ["platforms"],
    queryFn: () => api.listPlatforms(),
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
            <AdminPage
              isAdmin={isAdmin}
              platforms={platforms}
              onOpenLogin={() => setLoginOpen(true)}
              onCreateTopic={openCreateTopic}
              onEditTopic={openEditTopic}
            />
          }
        />
      </Routes>

      <CommandSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onSelectVideo={(videoId) => setSelectedVideo({ videoId })}
      />

      <AdminLoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />

      <TopicRuleEditorModal
        open={editorOpen}
        topic={editingTopic}
        platforms={platforms}
        onClose={() => setEditorOpen(false)}
      />

      <VideoInspectorDrawer
        videoId={selectedVideo?.videoId ?? null}
        topicId={selectedVideo?.topicId ?? null}
        isAdmin={isAdmin}
        onClose={() => setSelectedVideo(null)}
      />
    </Layout>
  );
}
