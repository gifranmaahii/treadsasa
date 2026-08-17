"use client"

import { useState } from "react"
import { UploadZone } from "@/components/media/upload-zone"
import { MediaGrid } from "@/components/media/media-grid"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

export default function MediaPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50">
          Media Library
        </h1>
        <p className="text-sm text-surface-500">
          Upload and manage your images and videos
        </p>
      </div>

      <Tabs defaultValue="library">
        <TabsList>
          <TabsTrigger value="library">Library</TabsTrigger>
          <TabsTrigger value="upload">Upload</TabsTrigger>
        </TabsList>
        <TabsContent value="library">
          <MediaGrid />
        </TabsContent>
        <TabsContent value="upload">
          <UploadZone />
        </TabsContent>
      </Tabs>
    </div>
  )
}
